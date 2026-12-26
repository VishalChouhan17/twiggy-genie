import { NextResponse } from "next/server";
import { previewOrder } from "@/db/repositories";
import { PreviewOrderInputSchema } from "@/domain/schemas";
import { handleRouteError } from "@/lib/http";
import { getSessionUserId } from "@/lib/session";

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const raw = await request.json().catch(() => ({}));
    const body = PreviewOrderInputSchema.parse(raw);
    return NextResponse.json(await previewOrder(userId, body));
  } catch (error) {
    return handleRouteError(error, "Unable to preview order.");
  }
}
