import { NextResponse } from "next/server";
import {
  addToCart,
  clearCart,
  removeFromCart,
  updateCartItem,
  viewCart,
} from "@/db/repositories";
import {
  AddToCartInputSchema,
  UpdateCartItemInputSchema,
} from "@/domain/schemas";
import { handleRouteError } from "@/lib/http";
import { getSessionUserId } from "@/lib/session";

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    return NextResponse.json(await viewCart(userId));
  } catch (error) {
    return handleRouteError(error, "Unable to fetch cart.");
  }
}

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const body = AddToCartInputSchema.parse(await request.json());
    return NextResponse.json(
      await addToCart(userId, body.dishId, body.quantity),
    );
  } catch (error) {
    return handleRouteError(error, "Unable to add item to cart.");
  }
}

export async function PATCH(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const body = UpdateCartItemInputSchema.parse(await request.json());
    return NextResponse.json(
      await updateCartItem(userId, body.dishId, body.quantity),
    );
  } catch (error) {
    return handleRouteError(error, "Unable to update cart item.");
  }
}

export async function DELETE(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const dishId = searchParams.get("dishId");
    if (dishId) {
      return NextResponse.json(await removeFromCart(userId, dishId));
    }
    return NextResponse.json(await clearCart(userId));
  } catch (error) {
    return handleRouteError(error, "Unable to clear cart.");
  }
}
