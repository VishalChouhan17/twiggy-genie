import { NextResponse } from "next/server";
import { cancelOrder } from "@/db/repositories";
import { handleRouteError } from "@/lib/http";
import { getSessionUserId } from "@/lib/session";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    return NextResponse.json(await cancelOrder(userId, id));
  } catch (error) {
    return handleRouteError(error, "Unable to cancel order.");
  }
}
