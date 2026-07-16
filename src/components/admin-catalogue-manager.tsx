"use client";

import { FormEvent, useMemo, useState } from "react";

import { RoomImage } from "@/components/room-image";
import type { Room, RoomPhoto, RoomTag } from "@/lib/types";

function sortedPhotos(photos: RoomPhoto[]): RoomPhoto[] {
  return [...photos].sort((first, second) => first.sortOrder - second.sortOrder);
}

function sortedTags(tags: RoomTag[]): RoomTag[] {
  return [...tags].sort((first, second) => first.name.localeCompare(second.name));
}

export function AdminCatalogueManager({ initialRooms, initialTags }: { initialRooms: Room[]; initialTags: RoomTag[] }) {
  const [rooms, setRooms] = useState(initialRooms);
  const [tags, setTags] = useState(initialTags);
  const [selectedRoomCode, setSelectedRoomCode] = useState("");
  const [roomSearch, setRoomSearch] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState("");
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState("#7043AE");
  const [tagSelections, setTagSelections] = useState<Record<string, string[]>>(() => Object.fromEntries(
    initialRooms.map((room) => [room.code, (room.tags ?? []).map((tag) => tag.id)]),
  ));

  const selectedRoom = useMemo(
    () => rooms.find((room) => room.code === selectedRoomCode),
    [rooms, selectedRoomCode],
  );
  const filteredRooms = useMemo(() => {
    const query = roomSearch.trim().toLowerCase();
    return rooms.filter((room) => !query || `${room.code} ${room.displayName} ${room.building}`.toLowerCase().includes(query));
  }, [roomSearch, rooms]);

  function showMessage(value: string, error = false) {
    setMessage(value);
    setIsError(error);
  }

  function updateSelectedRoom(update: (room: Room) => Room) {
    setRooms((current) => current.map((room) => room.code === selectedRoomCode ? update(room) : room));
  }

  function updatePhotoDraft(photoId: string, values: Partial<RoomPhoto>) {
    updateSelectedRoom((room) => ({
      ...room,
      photos: (room.photos ?? []).map((photo) => photo.id === photoId ? { ...photo, ...values } : photo),
    }));
  }

  async function createTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("create-tag");
    showMessage("");
    const response = await fetch("/api/admin/tags", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: newTagName, color: newTagColor }),
    });
    const payload = (await response.json()) as { tag?: RoomTag; error?: string };
    setBusy("");
    if (!response.ok || !payload.tag) {
      showMessage(payload.error ?? "Unable to create the tag.", true);
      return;
    }
    setTags((current) => sortedTags([...current, payload.tag!]));
    setNewTagName("");
    showMessage("Tag created.");
  }

  async function updateTag(tag: RoomTag) {
    setBusy(`tag-${tag.id}`);
    showMessage("");
    const response = await fetch("/api/admin/tags", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(tag),
    });
    const payload = (await response.json()) as { tag?: RoomTag; error?: string };
    setBusy("");
    if (!response.ok || !payload.tag) {
      showMessage(payload.error ?? "Unable to update the tag.", true);
      return;
    }
    setTags((current) => sortedTags(current.map((item) => item.id === tag.id ? payload.tag! : item)));
    setRooms((current) => current.map((room) => ({
      ...room,
      tags: (room.tags ?? []).map((item) => item.id === tag.id ? payload.tag! : item),
    })));
    showMessage("Tag updated.");
  }

  async function removeTag(tag: RoomTag) {
    showMessage("");
    const previewResponse = await fetch(`/api/admin/tags?id=${encodeURIComponent(tag.id)}&preview=true`, { method: "DELETE" });
    const preview = (await previewResponse.json()) as { affectedRooms?: number; error?: string };
    if (!previewResponse.ok) {
      showMessage(preview.error ?? "Unable to check tag usage.", true);
      return;
    }
    const affectedRooms = preview.affectedRooms ?? 0;
    if (!window.confirm(`Delete “${tag.name}”? It will be removed from ${affectedRooms} room${affectedRooms === 1 ? "" : "s"}.`)) {
      return;
    }
    setBusy(`tag-${tag.id}`);
    const response = await fetch(`/api/admin/tags?id=${encodeURIComponent(tag.id)}`, { method: "DELETE" });
    const payload = (await response.json()) as { error?: string };
    setBusy("");
    if (!response.ok) {
      showMessage(payload.error ?? "Unable to remove the tag.", true);
      return;
    }
    setTags((current) => current.filter((item) => item.id !== tag.id));
    setRooms((current) => current.map((room) => ({ ...room, tags: (room.tags ?? []).filter((item) => item.id !== tag.id) })));
    setTagSelections((current) => Object.fromEntries(
      Object.entries(current).map(([roomCode, tagIds]) => [roomCode, tagIds.filter((tagId) => tagId !== tag.id)]),
    ));
    showMessage("Tag deleted.");
  }

  function toggleTag(tagId: string, checked: boolean) {
    setTagSelections((current) => {
      const selected = current[selectedRoomCode] ?? [];
      return {
        ...current,
        [selectedRoomCode]: checked ? [...new Set([...selected, tagId])] : selected.filter((id) => id !== tagId),
      };
    });
  }

  async function saveRoomTags() {
    if (!selectedRoom) {
      return;
    }
    const tagIds = tagSelections[selectedRoom.code] ?? [];
    setBusy("room-tags");
    showMessage("");
    const response = await fetch(`/api/admin/rooms/${encodeURIComponent(selectedRoom.code)}/tags`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tagIds }),
    });
    const payload = (await response.json()) as { error?: string };
    setBusy("");
    if (!response.ok) {
      showMessage(payload.error ?? "Unable to save room tags.", true);
      return;
    }
    const assignedTags = tags.filter((tag) => tagIds.includes(tag.id));
    updateSelectedRoom((room) => ({ ...room, tags: assignedTags }));
    showMessage(`Tags saved for ${selectedRoom.displayName}.`);
  }

  async function addPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRoom) {
      return;
    }
    const form = event.currentTarget;
    setBusy("add-photo");
    showMessage("");
    const response = await fetch(`/api/admin/rooms/${encodeURIComponent(selectedRoom.code)}/photos`, {
      method: "POST",
      body: new FormData(form),
    });
    const payload = (await response.json()) as { photo?: RoomPhoto; error?: string };
    setBusy("");
    if (!response.ok || !payload.photo) {
      showMessage(payload.error ?? "Unable to add the photo.", true);
      return;
    }
    updateSelectedRoom((room) => ({ ...room, photos: sortedPhotos([...(room.photos ?? []), payload.photo!]) }));
    form.reset();
    showMessage("Photo added.");
  }

  async function savePhoto(photo: RoomPhoto) {
    setBusy(`photo-${photo.id}`);
    showMessage("");
    const response = await fetch(`/api/admin/photos/${encodeURIComponent(photo.id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ altText: photo.altText, sortOrder: photo.sortOrder }),
    });
    const payload = (await response.json()) as { photo?: RoomPhoto; error?: string };
    setBusy("");
    if (!response.ok || !payload.photo) {
      showMessage(payload.error ?? "Unable to update the photo.", true);
      return;
    }
    updateSelectedRoom((room) => ({
      ...room,
      photos: sortedPhotos((room.photos ?? []).map((item) => item.id === photo.id ? payload.photo! : item)),
    }));
    showMessage("Photo updated.");
  }

  async function removePhoto(photo: RoomPhoto) {
    if (!window.confirm(`Remove this photo from ${selectedRoom?.displayName ?? "the room"}?`)) {
      return;
    }
    setBusy(`photo-${photo.id}`);
    showMessage("");
    const response = await fetch(`/api/admin/photos/${encodeURIComponent(photo.id)}`, { method: "DELETE" });
    const payload = (await response.json()) as { error?: string };
    setBusy("");
    if (!response.ok) {
      showMessage(payload.error ?? "Unable to remove the photo.", true);
      return;
    }
    updateSelectedRoom((room) => ({ ...room, photos: (room.photos ?? []).filter((item) => item.id !== photo.id) }));
    showMessage("Photo removed.");
  }

  return (
    <section className="catalogue-grid">
      <aside className="catalogue-sidebar">
        <h2>Rooms</h2>
        <p className="field-help">Choose any catalogue room to manage its photos and suitability tags.</p>
        <label>Find a room<input value={roomSearch} onChange={(event) => setRoomSearch(event.target.value)} placeholder="Room code or building" /></label>
        <label>Room<select value={selectedRoomCode} onChange={(event) => setSelectedRoomCode(event.target.value)}><option value="">Choose a room</option>{filteredRooms.map((room) => <option key={room.code} value={room.code}>{room.displayName} · {room.building}</option>)}</select></label>
        <p className="catalogue-count">{filteredRooms.length} rooms shown</p>

        <div className="tag-manager">
          <h3>Shared tags</h3>
          <form className="tag-create-form" onSubmit={createTag}>
            <input aria-label="New tag name" required maxLength={50} value={newTagName} onChange={(event) => setNewTagName(event.target.value)} placeholder="New tag" />
            <input aria-label="New tag color" className="color-input" type="color" value={newTagColor} onChange={(event) => setNewTagColor(event.target.value)} />
            <button disabled={busy === "create-tag"} type="submit">Add</button>
          </form>
          <div className="tag-list">
            {tags.map((tag) => (
              <div className="tag-row" key={tag.id}>
                <input aria-label={`${tag.name} name`} maxLength={50} value={tag.name} onChange={(event) => setTags((current) => current.map((item) => item.id === tag.id ? { ...item, name: event.target.value } : item))} />
                <input aria-label={`${tag.name} color`} className="color-input" type="color" value={tag.color} onChange={(event) => setTags((current) => current.map((item) => item.id === tag.id ? { ...item, color: event.target.value } : item))} />
                <button disabled={busy === `tag-${tag.id}`} type="button" onClick={() => updateTag(tag)}>Save</button>
                <button disabled={busy === `tag-${tag.id}`} type="button" onClick={() => removeTag(tag)}>Delete</button>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <div className="catalogue-editor">
        {message && <p className={`admin-message ${isError ? "admin-message--error" : ""}`} role={isError ? "alert" : "status"}>{message}</p>}
        {!selectedRoom && <div className="empty-state"><h2>Choose a room to begin</h2><p>Photos and tags added here appear in the requester room picker.</p></div>}
        {selectedRoom && (
          <>
            <header className="catalogue-editor__header"><div><p className="eyebrow">{selectedRoom.code}</p><h2>{selectedRoom.displayName}</h2><p>{selectedRoom.building} · {selectedRoom.roomType} · {selectedRoom.capacity ? `${selectedRoom.capacity} seats` : "Capacity not listed"}</p></div></header>

            <fieldset className="tag-checkboxes">
              <legend>Suitability tags</legend>
              {tags.map((tag) => <label key={tag.id} className="check-row"><input type="checkbox" checked={(tagSelections[selectedRoom.code] ?? []).includes(tag.id)} onChange={(event) => toggleTag(tag.id, event.target.checked)} /><span className="tag-swatch" style={{ backgroundColor: tag.color }} />{tag.name}</label>)}
              {!tags.length && <p className="field-help">Create a shared tag first.</p>}
            </fieldset>
            <button className="button-primary" disabled={busy === "room-tags"} type="button" onClick={saveRoomTags}>Save room tags</button>

            <section className="photo-manager">
              <div className="dashboard-toolbar"><div><h3>Room photos</h3><p className="field-help">The lowest display order is used as the main room photo.</p></div><span>{selectedRoom.photos?.length ?? 0} photos</span></div>
              <div className="photo-list">
                {sortedPhotos(selectedRoom.photos ?? []).map((photo) => (
                  <article className="photo-item" key={photo.id}>
                    <RoomImage room={{ ...selectedRoom, sourcePhotoUrl: null, photos: [photo] }} compact />
                    <div className="photo-item__fields">
                      <label>Alt text<input maxLength={240} value={photo.altText} onChange={(event) => updatePhotoDraft(photo.id, { altText: event.target.value })} /></label>
                      <label>Display order<input min="0" type="number" value={photo.sortOrder} onChange={(event) => updatePhotoDraft(photo.id, { sortOrder: Number(event.target.value) })} /></label>
                      <div className="photo-item__actions"><button disabled={busy === `photo-${photo.id}`} type="button" onClick={() => savePhoto(photo)}>Save</button><button disabled={busy === `photo-${photo.id}`} type="button" onClick={() => removePhoto(photo)}>Remove</button></div>
                    </div>
                  </article>
                ))}
              </div>
              {!selectedRoom.photos?.length && <p className="empty-state">No managed photos yet. The original catalogue image is still used when available.</p>}

              <form className="photo-form" onSubmit={addPhoto}>
                <label>Upload image<input name="file" type="file" accept="image/jpeg,image/png,image/webp" /></label>
                <span>or</span>
                <label>External image URL<input name="externalUrl" type="url" placeholder="https://…" /></label>
                <label className="photo-form__wide">Alt text<input required maxLength={240} name="altText" placeholder="Room facing the presentation wall" /></label>
                <label>Display order<input defaultValue="0" min="0" name="sortOrder" type="number" /></label>
                <button disabled={busy === "add-photo"} type="submit">{busy === "add-photo" ? "Adding…" : "Add photo"}</button>
                <p className="field-help photo-form__wide">Upload a JPEG, PNG, or WebP file under 10 MB, or provide an approved public image URL.</p>
              </form>
            </section>
          </>
        )}
      </div>
    </section>
  );
}
