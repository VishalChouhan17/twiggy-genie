import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/db/client";
import { signAccessToken, verifyPassword } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export async function POST(request: Request) {
  try {
    let body;
    try {
      body = LoginSchema.parse(await request.json());
    } catch (error) {
      if (error instanceof ZodError) {
        return NextResponse.json(
          { error: "Invalid login.", issues: error.flatten() },
          { status: 400 },
        );
      }
      if (error instanceof SyntaxError) {
        return NextResponse.json(
          { error: "Invalid login." },
          { status: 400 },
        );
      }
      throw error;
    }
    const user = await prisma.user.findUnique({
      where: { email: body.email.toLowerCase() },
    });
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 },
      );
    }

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
        { error: "Invalid login.", issues: error.flatten() },
        { status: 400 },
      );
    }
    console.error("Login failed.", error);
    return NextResponse.json(
      { error: "Unable to log in." },
      { status: 500 },
    );
  }
}
