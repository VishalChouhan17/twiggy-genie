import { NextResponse } from "next/server";
import { prisma } from "@/db/client";
import { getSessionUserId } from "@/lib/session";

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ authenticated: false, profile: null });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        address: true,
        city: true,
        lat: true,
        lng: true,
        diet: true,
        allergens: true,
        budget: true,
      },
    });
    if (!user) {
      return NextResponse.json({ authenticated: false, profile: null });
    }
    return NextResponse.json({ authenticated: true, profile: user });
  } catch (error) {
    console.error("Session lookup failed.", error);
    return NextResponse.json({ authenticated: false, profile: null });
  }
}
