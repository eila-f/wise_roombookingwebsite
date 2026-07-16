import { randomInt, randomUUID } from "node:crypto";

import { calculateAvEstimate, getUrgencyReasons } from "@/lib/booking-rules";
import { findRoomByCode, seedRooms } from "@/lib/catalog";
import { shouldClearUrgency } from "@/lib/request-workflow";
import type { BookingRequestInput, BookingStatus, Room, RoomPhoto, RoomTag } from "@/lib/types";
import { getSupabaseAdmin } from "@/lib/server/supabase";

type RoomSummary = {
  code: string;
  display_name: string;
  building: string;
};

type DatabaseAlternative = {
  preference_rank: number;
  room_code: string | null;
  custom_room: string | null;
};

type DatabaseRoomPhoto = {
  id: string;
  room_code: string;
  kind: RoomPhoto["kind"];
  url: string;
  storage_path: string | null;
  alt_text: string;
  sort_order: number;
};

type DatabaseRoomTag = {
  id: string;
  name: string;
  color: string;
};

type DatabaseRoomTagAssignment = {
  room_code: string;
  tag_id: string;
};

type DatabaseBookingRequest = {
  id: string;
  reference: string;
  email: string;
  requester_name: string | null;
  team: string;
  purpose: string;
  event_date: string;
  start_time: string;
  end_time: string;
  attendees: number;
  requires_av: boolean;
  av_details: string | null;
  av_estimate_cents: number | null;
  urgency_reasons: string[];
  is_urgent: boolean;
  status: BookingStatus;
  primary_room_code: string | null;
  primary_custom_room: string | null;
  created_at: string;
  booking_request_alternatives?: DatabaseAlternative[];
};

export type AdminBookingRequest = DatabaseBookingRequest & {
  primary_room?: RoomSummary | null;
  booking_request_alternatives?: Array<DatabaseAlternative & { room?: RoomSummary | null }>;
};

const requestSelection = "*, booking_request_alternatives(preference_rank, room_code, custom_room)";

function roomSummary(roomCode: string | null): RoomSummary | null {
  if (!roomCode) {
    return null;
  }
  const room = findRoomByCode(seedRooms, roomCode);
  return {
    code: roomCode,
    display_name: room?.displayName ?? roomCode,
    building: room?.building ?? "Catalogue room",
  };
}

function roomByCode(roomCode?: string): Room | undefined {
  return roomCode ? findRoomByCode(seedRooms, roomCode) : undefined;
}

function requireCatalogueRoom(roomCode: string): Room {
  const room = roomByCode(roomCode);
  if (!room) {
    throw new Error(`The room ${roomCode} is not in the catalogue.`);
  }
  return room;
}

function mapRoomPhoto(row: DatabaseRoomPhoto): RoomPhoto {
  return {
    id: row.id,
    kind: row.kind,
    url: row.url,
    storagePath: row.storage_path,
    altText: row.alt_text,
    sortOrder: row.sort_order,
  };
}

export async function listCatalogueRooms(): Promise<Room[]> {
  const supabase = getSupabaseAdmin();
  const [photoResult, tagResult, assignmentResult] = await Promise.all([
    supabase.from("room_photos").select("id, room_code, kind, url, storage_path, alt_text, sort_order").order("sort_order").order("created_at"),
    supabase.from("room_tags").select("id, name, color").order("name"),
    supabase.from("room_tag_assignments").select("room_code, tag_id"),
  ]);
  const error = photoResult.error ?? tagResult.error ?? assignmentResult.error;
  if (error) {
    throw error;
  }

  const photosByRoom = new Map<string, RoomPhoto[]>();
  for (const row of (photoResult.data ?? []) as DatabaseRoomPhoto[]) {
    const photos = photosByRoom.get(row.room_code) ?? [];
    photos.push(mapRoomPhoto(row));
    photosByRoom.set(row.room_code, photos);
  }

  const tags = (tagResult.data ?? []) as DatabaseRoomTag[];
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
  const tagsByRoom = new Map<string, RoomTag[]>();
  for (const assignment of (assignmentResult.data ?? []) as DatabaseRoomTagAssignment[]) {
    const tag = tagsById.get(assignment.tag_id);
    if (!tag) {
      continue;
    }
    const roomTags = tagsByRoom.get(assignment.room_code) ?? [];
    roomTags.push(tag);
    tagsByRoom.set(assignment.room_code, roomTags);
  }

  return seedRooms.map((room) => ({
    ...room,
    photos: photosByRoom.get(room.code) ?? [],
    tags: (tagsByRoom.get(room.code) ?? []).sort((first, second) => first.name.localeCompare(second.name)),
  }));
}

export async function listTags(): Promise<RoomTag[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("room_tags").select("id, name, color").order("name");
  if (error) {
    throw error;
  }
  return (data ?? []) as RoomTag[];
}

function mapBookingRequest(row: DatabaseBookingRequest): AdminBookingRequest {
  return {
    ...row,
    primary_room: roomSummary(row.primary_room_code),
    booking_request_alternatives: (row.booking_request_alternatives ?? []).map((alternative) => ({
      ...alternative,
      room: roomSummary(alternative.room_code),
    })),
  };
}

function requestReference(eventDate: string): string {
  return `WISE-${eventDate.slice(0, 4)}-${randomInt(1000, 10000)}`;
}

export async function createBookingRequest(input: BookingRequestInput): Promise<AdminBookingRequest> {
  const roomCodes = [input.primaryChoice.roomCode, ...input.alternatives.map((choice) => choice.roomCode)].filter(
    (code): code is string => Boolean(code),
  );
  const unknownCode = roomCodes.find((code) => !roomByCode(code));
  if (unknownCode) {
    throw new Error(`The room ${unknownCode} is no longer in the catalogue. Please choose another room.`);
  }

  const primaryRoom = roomByCode(input.primaryChoice.roomCode);
  const alternativeRooms = input.alternatives.map((choice) => roomByCode(choice.roomCode));
  const urgencyReasons = getUrgencyReasons(input.eventDate, input.startTime, input.endTime, [primaryRoom, ...alternativeRooms]);
  const avEstimateCents = calculateAvEstimate(input.requiresAv, input.eventDate, primaryRoom);
  if (avEstimateCents !== null && !input.avAcknowledged) {
    throw new Error("Acknowledge the SOP AV estimate before submitting the request.");
  }

  const supabase = getSupabaseAdmin();
  const requestPayload = {
    email: input.email,
    requester_name: input.requesterName,
    team: input.team,
    purpose: input.purpose,
    event_date: input.eventDate,
    start_time: input.startTime,
    end_time: input.endTime,
    attendees: input.attendees,
    requires_av: input.requiresAv,
    av_details: input.avDetails || null,
    av_estimate_cents: avEstimateCents,
    av_acknowledged: input.avAcknowledged,
    primary_room_code: input.primaryChoice.roomCode ?? null,
    primary_custom_room: input.primaryChoice.customRoom || null,
    urgency_reasons: urgencyReasons,
    is_urgent: urgencyReasons.length > 0,
  };

  let request: AdminBookingRequest | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await supabase
      .from("booking_requests")
      .insert({ ...requestPayload, reference: requestReference(input.eventDate) })
      .select(requestSelection)
      .single();
    if (!error && data) {
      request = mapBookingRequest(data as DatabaseBookingRequest);
      break;
    }
    if (error?.code !== "23505") {
      throw error;
    }
  }
  if (!request) {
    throw new Error("Unable to create a unique request reference. Please try again.");
  }

  if (input.alternatives.length) {
    const alternativeRows = input.alternatives.map((choice, index) => ({
      booking_request_id: request.id,
      preference_rank: index + 1,
      room_code: choice.roomCode ?? null,
      custom_room: choice.customRoom || null,
    }));
    const { error } = await supabase.from("booking_request_alternatives").insert(alternativeRows);
    if (error) {
      throw error;
    }
  }

  return request;
}

export async function listBookingRequests(): Promise<AdminBookingRequest[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("booking_requests")
    .select(requestSelection)
    .order("is_urgent", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    throw error;
  }
  return ((data ?? []) as DatabaseBookingRequest[]).map(mapBookingRequest);
}

export async function updateBookingStatus(id: string, status: BookingStatus): Promise<AdminBookingRequest> {
  const supabase = getSupabaseAdmin();
  const values = shouldClearUrgency(status) ? { status, is_urgent: false } : { status };
  const { data, error } = await supabase.from("booking_requests").update(values).eq("id", id).select(requestSelection).single();
  if (error) {
    throw error;
  }
  return mapBookingRequest(data as DatabaseBookingRequest);
}

export async function addRoomPhoto(roomCode: string, photo: Omit<RoomPhoto, "id">): Promise<RoomPhoto> {
  requireCatalogueRoom(roomCode);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("room_photos")
    .insert({
      room_code: roomCode,
      kind: photo.kind,
      url: photo.url,
      storage_path: photo.storagePath ?? null,
      alt_text: photo.altText,
      sort_order: photo.sortOrder,
    })
    .select("id, room_code, kind, url, storage_path, alt_text, sort_order")
    .single();
  if (error) {
    throw error;
  }
  return mapRoomPhoto(data as DatabaseRoomPhoto);
}

export async function uploadRoomPhoto(roomCode: string, file: File, altText: string, sortOrder: number): Promise<RoomPhoto> {
  requireCatalogueRoom(roomCode);
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const roomFolder = roomCode.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  const objectPath = `${roomFolder}/${randomUUID()}.${extension}`;
  const supabase = getSupabaseAdmin();
  const { error: storageError } = await supabase.storage.from("room-photos").upload(objectPath, file, {
    contentType: file.type,
    upsert: false,
  });
  if (storageError) {
    throw storageError;
  }
  const { data } = supabase.storage.from("room-photos").getPublicUrl(objectPath);
  try {
    return await addRoomPhoto(roomCode, {
      kind: "upload",
      url: data.publicUrl,
      storagePath: objectPath,
      altText,
      sortOrder,
    });
  } catch (error) {
    await supabase.storage.from("room-photos").remove([objectPath]);
    throw error;
  }
}

export async function updateRoomPhoto(photoId: string, altText: string, sortOrder: number): Promise<RoomPhoto> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("room_photos")
    .update({ alt_text: altText, sort_order: sortOrder })
    .eq("id", photoId)
    .select("id, room_code, kind, url, storage_path, alt_text, sort_order")
    .single();
  if (error) {
    throw error;
  }
  return mapRoomPhoto(data as DatabaseRoomPhoto);
}

export async function deleteRoomPhoto(photoId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { data: photo, error: fetchError } = await supabase
    .from("room_photos")
    .select("kind, storage_path")
    .eq("id", photoId)
    .maybeSingle();
  if (fetchError) {
    throw fetchError;
  }
  if (photo?.kind === "upload" && photo.storage_path) {
    const { error: storageError } = await supabase.storage.from("room-photos").remove([photo.storage_path]);
    if (storageError) {
      throw storageError;
    }
  }
  const { error } = await supabase.from("room_photos").delete().eq("id", photoId);
  if (error) {
    throw error;
  }
}

export async function saveTag(name: string, color: string, id?: string): Promise<RoomTag> {
  const supabase = getSupabaseAdmin();
  const values = { name: name.trim(), color: color.toUpperCase() };
  const query = id
    ? supabase.from("room_tags").update(values).eq("id", id).select("id, name, color").single()
    : supabase.from("room_tags").insert(values).select("id, name, color").single();
  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data as RoomTag;
}

export async function countTagAssignments(tagId: string): Promise<number> {
  const supabase = getSupabaseAdmin();
  const { count, error } = await supabase
    .from("room_tag_assignments")
    .select("*", { count: "exact", head: true })
    .eq("tag_id", tagId);
  if (error) {
    throw error;
  }
  return count ?? 0;
}

export async function deleteTag(tagId: string): Promise<number> {
  const affectedRooms = await countTagAssignments(tagId);
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("room_tags").delete().eq("id", tagId);
  if (error) {
    throw error;
  }
  return affectedRooms;
}

export async function assignTags(roomCode: string, tagIds: string[]): Promise<void> {
  requireCatalogueRoom(roomCode);
  const supabase = getSupabaseAdmin();
  const { error: deleteError } = await supabase.from("room_tag_assignments").delete().eq("room_code", roomCode);
  if (deleteError) {
    throw deleteError;
  }
  if (!tagIds.length) {
    return;
  }
  const { error } = await supabase
    .from("room_tag_assignments")
    .insert([...new Set(tagIds)].map((tagId) => ({ room_code: roomCode, tag_id: tagId })));
  if (error) {
    throw error;
  }
}
