import { NextResponse } from "next/server";

import { requireAdminResponse } from "@/lib/server/require-admin";
import { addRoomPhoto, uploadRoomPhoto } from "@/lib/server/repository";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maximumFileSize = 10 * 1024 * 1024;

function validExternalImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }

  const { code } = await context.params;
  const formData = await request.formData();
  const altText = String(formData.get("altText") ?? "").trim();
  const sortOrder = Number(formData.get("sortOrder") ?? 0);
  const externalUrl = String(formData.get("externalUrl") ?? "").trim();
  const file = formData.get("file");

  if (!altText || altText.length > 240) {
    return NextResponse.json({ error: "Alt text between 1 and 240 characters is required." }, { status: 400 });
  }
  if (!Number.isInteger(sortOrder) || sortOrder < 0) {
    return NextResponse.json({ error: "Display order must be a whole number of zero or greater." }, { status: 400 });
  }

  try {
    if (file instanceof File && file.size > 0) {
      if (!allowedTypes.has(file.type) || file.size > maximumFileSize) {
        return NextResponse.json({ error: "Upload a JPEG, PNG, or WebP image under 10 MB." }, { status: 400 });
      }
      return NextResponse.json({ photo: await uploadRoomPhoto(code, file, altText, sortOrder) }, { status: 201 });
    }
    if (!validExternalImageUrl(externalUrl)) {
      return NextResponse.json({ error: "Provide an image upload or a valid HTTP image URL." }, { status: 400 });
    }
    return NextResponse.json(
      { photo: await addRoomPhoto(code, { kind: "external", url: externalUrl, altText, sortOrder }) },
      { status: 201 },
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to save the room photo." }, { status: 500 });
  }
}
