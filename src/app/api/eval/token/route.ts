import { Diet } from "@prisma/client";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/db/client";
import { signAccessToken } from "@/lib/auth";
import {
  getCityCoordinates,
  normalizeAllergens,
  normalizeCityName,
} from "@/lib/cities";
import { SESSION_COOKIE } from "@/lib/session";

const EvalTokenSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1),
  budget: z.number().int().positive().optional().default(500),
  address: z.string().min(1).optional(),
  setCookie: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const body = EvalTokenSchema.parse(await request.json());
    const city = normalizeCityName(body.city);
    const coordinates = getCityCoordinates(city);
    const allergens = normalizeAllergens(body.allergens);
    const email = `eval-${crypto.randomUUID()}@twiggy.local`;

    const user = await prisma.user.create({
      data: {
        email,
        // Non-bcrypt marker guarantees password login is disabled for eval accounts
        // and avoids expensive bcrypt hashing on every automated test token request.
        passwordHash: "!eval-no-password-login",
        address: body.address?.trim() || `${city} Central`,
        city,
        lat: coordinates.lat,
        lng: coordinates.lng,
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

    const response = NextResponse.json({ token });
    if (body.setCookie) {
      response.cookies.set(SESSION_COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }
    return response;
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid eval profile.", issues: error.flatten() },
        { status: 400 },
      );
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Invalid JSON body." },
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
