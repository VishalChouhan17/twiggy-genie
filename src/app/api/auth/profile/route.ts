import { Diet } from "@prisma/client";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/db/client";
import { getSessionUserId } from "@/lib/session";

const ProfileSchema = z.object({
  address: z.string().min(1),
  city: z.string().min(1),
  lat: z.number(),
  lng: z.number(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()),
  budget: z.number().int().positive(),
});

async function requireUserId() {
  const userId = await getSessionUserId();
  if (!userId) {
    return null;
  }
  return userId;
}

export async function GET() {
  try {
    const userId = await requireUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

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
      return NextResponse.json(
        { error: "User profile was not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ profile: user });
  } catch (error) {
    console.error("Profile read failed.", error);
    return NextResponse.json(
      { error: "Unable to read profile." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const userId = await requireUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    let body;
    try {
      body = ProfileSchema.parse(await request.json());
    } catch (error) {
      if (error instanceof ZodError) {
        return NextResponse.json(
          { error: "Invalid profile.", issues: error.flatten() },
          { status: 400 },
        );
      }
      if (error instanceof SyntaxError) {
        return NextResponse.json(
          { error: "Invalid profile." },
          { status: 400 },
        );
      }
      throw error;
    }
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        address: body.address,
        city: body.city,
        lat: body.lat,
        lng: body.lng,
        diet: body.diet as Diet,
        allergens: body.allergens,
        budget: body.budget,
      },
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
    return NextResponse.json({ profile: user });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid profile.", issues: error.flatten() },
        { status: 400 },
      );
    }
    console.error("Profile update failed.", error);
    return NextResponse.json(
      { error: "Unable to update profile." },
      { status: 500 },
    );
  }
}
