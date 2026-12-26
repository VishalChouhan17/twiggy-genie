import { NextResponse } from "next/server";
import { listOrders, placeOrder } from "@/db/repositories";
import { PlaceOrderInputSchema } from "@/domain/schemas";
import { handleRouteError } from "@/lib/http";
import { getSessionUserId } from "@/lib/session";

export async function GET(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const rawLimit = searchParams.get("limit");
    const limit = rawLimit ? Number(rawLimit) : 10;
    const orders = await listOrders(
      userId,
      Number.isFinite(limit) ? Math.trunc(limit) : 10,
    );
    return NextResponse.json({ orders });
  } catch (error) {
    return handleRouteError(error, "Unable to list orders.");
  }
}

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const body = PlaceOrderInputSchema.parse(await request.json());
    const order = await placeOrder(userId, body.confirmationId);
    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "Unable to place order.");
  }
}
