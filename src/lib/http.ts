import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CommerceError } from "@/db/repositories";

export function handleRouteError(error: unknown, fallbackMessage: string) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Invalid request.", issues: error.flatten() },
      { status: 400 },
    );
  }
  if (error instanceof CommerceError) {
    const status =
      error.code === "NOT_FOUND"
        ? 404
        : error.code === "CANCEL_NOT_ALLOWED" ||
            error.code === "CONFIRMATION_INVALID"
          ? 409
          : error.code === "POLICY_VIOLATION"
            ? 422
            : 400;
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status },
    );
  }
  console.error(fallbackMessage, error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
