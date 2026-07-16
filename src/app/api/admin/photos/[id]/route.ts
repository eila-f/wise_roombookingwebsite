import { NextResponse } from "next/server";

import { requireAdminResponse } from "@/lib/server/require-admin";
import { deleteRoomPhoto, updateRoomPhoto } from "@/lib/server/repository";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }

  const { id } = await context.params;
  const body = (await request.json()) as { altText?: string; sortOrder?: number };
  const altText = body.altText?.trim();
  if (!altText || altText.length > 240 || !Number.isInteger(body.sortOrder) || body.sortOrder === undefined || body.sortOrder < 0) {
    return NextResponse.json({ error: "Alt text and a valid display order are required." }, { status: 400 });
  }

  try {
    return NextResponse.json({ photo: await updateRoomPhoto(id, altText, body.sortOrder) });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to update the room photo." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }

  const { id } = await context.params;
  try {
    await deleteRoomPhoto(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to remove the room photo." }, { status: 500 });
  }
}
