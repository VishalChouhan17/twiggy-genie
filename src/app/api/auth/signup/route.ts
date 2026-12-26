import { Diet } from "@prisma/client";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/db/client";
import { hashPassword, signAccessToken } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  address: z.string().min(1),
  city: z.string().min(1),
  lat: z.number(),
  lng: z.number(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  budget: z.number().int().positive(),
});

export async function POST(request: Request) {
  try {
    let body;
    try {
      body = SignupSchema.parse(await request.json());
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return NextResponse.json(
          { error: "An account with this email already exists." },
          { status: 409 },
        );
      }
      if (error instanceof ZodError) {
        return NextResponse.json(
          { error: "Invalid signup profile.", issues: error.flatten() },
          { status: 400 },
        );
      }
      if (error instanceof SyntaxError) {
        return NextResponse.json(
          { error: "Invalid signup profile." },
          { status: 400 },
        );
      }
      throw error;
    }
    const passwordHash = await hashPassword(body.password);
    const user = await prisma.user.create({
      data: {
        email: body.email.toLowerCase(),
        passwordHash,
        address: body.address,
        city: body.city,
        lat: body.lat,
        lng: body.lng,
        diet: body.diet as Diet,
        allergens: body.allergens,
        budget: body.budget,
      },
    });
    const token = await signAccessToken({
      userId: user.id,
      email: user.email,
    });
    const response = NextResponse.json({ userId: user.id });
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
    console.error("Signup failed.", error);
    return NextResponse.json(
      { error: "Unable to create account." },
      { status: 500 },
    );
  }
}
