import { NextResponse } from "next/server";
import { getMenu } from "@/db/repositories";
import { handleRouteError } from "@/lib/http";
import { getSessionUserId } from "@/lib/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const data = await getMenu(userId, id);
    return NextResponse.json(data);
  } catch (error) {
    return handleRouteError(error, "Unable to load menu.");
  }
}
