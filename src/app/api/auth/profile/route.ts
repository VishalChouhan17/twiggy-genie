import { Diet } from "@prisma/client";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/db/client";
import {
  getCityCoordinates,
  normalizeAllergens,
  normalizeCityName,
} from "@/lib/cities";
import { getSessionUserId } from "@/lib/session";

const ProfileSchema = z.object({
  address: z.string().min(1),
  city: z.string().min(1),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()),
  budget: z.number().int().positive(),
});

export async function GET() {
  try {
    const userId = await getSessionUserId();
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
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const body = ProfileSchema.parse(await request.json());
    const city = normalizeCityName(body.city);
    const defaultCoords = getCityCoordinates(city);
    const allergens = normalizeAllergens(body.allergens);

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        address: body.address.trim(),
        city,
        lat: body.lat ?? defaultCoords.lat,
        lng: body.lng ?? defaultCoords.lng,
        diet: body.diet as Diet,
        allergens,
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
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Invalid JSON body." },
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
