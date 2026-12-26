import { Diet, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/db/client";
import { hashPassword, signAccessToken } from "@/lib/auth";
import {
  getCityCoordinates,
  normalizeAllergens,
  normalizeCityName,
} from "@/lib/cities";
import { SESSION_COOKIE } from "@/lib/session";

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  address: z.string().min(1),
  city: z.string().min(1),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  budget: z.number().int().positive().default(500),
});

export async function POST(request: Request) {
  try {
    const body = SignupSchema.parse(await request.json());
    const city = normalizeCityName(body.city);
    const defaultCoords = getCityCoordinates(city);
    const allergens = normalizeAllergens(body.allergens);
    const passwordHash = await hashPassword(body.password);

    const user = await prisma.user.create({
      data: {
        email: body.email.trim().toLowerCase(),
        passwordHash,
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
    const token = await signAccessToken({
      userId: user.id,
      email: user.email,
    });
    const response = NextResponse.json(
      { userId: user.id, profile: user },
      { status: 201 },
    );
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid signup profile.", issues: error.flatten() },
        { status: 400 },
      );
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }
    console.error("Signup failed.", error);
    return NextResponse.json(
      { error: "Unable to create account." },
      { status: 500 },
    );
  }
}
