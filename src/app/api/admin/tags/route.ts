import { NextResponse } from "next/server";

import { requireAdminResponse } from "@/lib/server/require-admin";
import { countTagAssignments, deleteTag, listTags, saveTag } from "@/lib/server/repository";

const colorPattern = /^#[0-9A-F]{6}$/i;

function validateTag(name?: string, color?: string): string | null {
  if (!name?.trim() || name.trim().length > 50) {
    return "A tag name between 1 and 50 characters is required.";
  }
  if (!color || !colorPattern.test(color)) {
    return "Choose a valid tag color.";
  }
  return null;
}

export async function GET() {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }
  try {
    return NextResponse.json({ tags: await listTags() });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to load tags." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }
  const body = (await request.json()) as { name?: string; color?: string };
  const validationError = validateTag(body.name, body.color);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }
  try {
    return NextResponse.json({ tag: await saveTag(body.name!, body.color!) }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to create the tag. Tag names must be unique." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }
  const body = (await request.json()) as { id?: string; name?: string; color?: string };
  const validationError = validateTag(body.name, body.color);
  if (!body.id || validationError) {
    return NextResponse.json({ error: validationError ?? "A tag id is required." }, { status: 400 });
  }
  try {
    return NextResponse.json({ tag: await saveTag(body.name!, body.color!, body.id) });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to update the tag. Tag names must be unique." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "A tag id is required." }, { status: 400 });
  }
  try {
    const affectedRooms = url.searchParams.get("preview") === "true"
      ? await countTagAssignments(id)
      : await deleteTag(id);
    return NextResponse.json({ affectedRooms });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to remove the tag." }, { status: 500 });
  }
}
