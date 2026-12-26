import { Diet } from "@prisma/client";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/db/client";
import { hashPassword, signAccessToken } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";

const EvalTokenSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1),
  budget: z.number().int().positive(),
});

const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export async function POST(request: Request) {
  try {
    let body;
    try {
      body = EvalTokenSchema.parse(await request.json());
    } catch (error) {
      if (error instanceof ZodError) {
        return NextResponse.json(
          { error: "Invalid eval profile.", issues: error.flatten() },
          { status: 400 },
        );
      }
      if (error instanceof SyntaxError) {
        return NextResponse.json(
          { error: "Invalid eval profile." },
          { status: 400 },
        );
      }
      throw error;
    }
    const coordinates = CITY_COORDINATES[body.city] ?? {
      lat: 0,
      lng: 0,
    };
    const email = `eval-${crypto.randomUUID()}@twiggy.local`;
    const passwordHash = await hashPassword(crypto.randomUUID());
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        address: body.city,
        city: body.city,
        lat: coordinates.lat,
        lng: coordinates.lng,
        diet: body.diet as Diet,
        allergens: body.allergens,
        budget: body.budget,
      },
    });
    const token = await signAccessToken({
      userId: user.id,
      email: user.email,
    });

    const response = NextResponse.json({ token });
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
        { error: "Invalid eval profile.", issues: error.flatten() },
        { status: 400 },
      );
    }

    console.error("Eval token creation failed.", error);
    return NextResponse.json(
      { error: "Unable to create eval token." },
      { status: 500 },
    );
  }
}
