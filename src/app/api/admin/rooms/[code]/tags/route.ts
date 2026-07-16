import { NextResponse } from "next/server";

import { requireAdminResponse } from "@/lib/server/require-admin";
import { assignTags } from "@/lib/server/repository";

export async function PATCH(request: Request, context: { params: Promise<{ code: string }> }) {
  const unauthorized = await requireAdminResponse();
  if (unauthorized) {
    return unauthorized;
  }

  const { code } = await context.params;
  const body = (await request.json()) as { tagIds?: unknown };
  if (!Array.isArray(body.tagIds) || body.tagIds.some((tagId) => typeof tagId !== "string")) {
    return NextResponse.json({ error: "A valid list of tag ids is required." }, { status: 400 });
  }

  try {
    await assignTags(code, body.tagIds);
    return NextResponse.json({ tagIds: body.tagIds });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Unable to update room tags." }, { status: 500 });
  }
}
