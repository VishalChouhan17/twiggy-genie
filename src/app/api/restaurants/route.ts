import { NextResponse } from "next/server";
import { searchRestaurants } from "@/db/repositories";
import { SearchRestaurantsInputSchema } from "@/domain/schemas";
import { handleRouteError } from "@/lib/http";
import { getSessionUserId } from "@/lib/session";

function parseOptionalInt(value: string | null) {
  if (value === null || value === "") return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : undefined;
}

function parseOptionalFloat(value: string | null) {
  if (value === null || value === "") return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

export async function GET(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const input = SearchRestaurantsInputSchema.parse({
      city: searchParams.get("city") ?? undefined,
      cuisine: searchParams.get("cuisine") ?? undefined,
      query: searchParams.get("query") ?? searchParams.get("q") ?? undefined,
      veg:
        searchParams.get("veg") === "true"
          ? true
          : searchParams.get("veg") === "false"
            ? false
            : undefined,
      maxPrice: parseOptionalInt(searchParams.get("maxPrice")),
      minRating: parseOptionalFloat(searchParams.get("minRating")),
      maxEta: parseOptionalInt(searchParams.get("maxEta")),
      spiceLevel: parseOptionalInt(searchParams.get("spiceLevel")),
      minSpiceLevel: parseOptionalInt(searchParams.get("minSpiceLevel")),
      maxSpiceLevel: parseOptionalInt(searchParams.get("maxSpiceLevel")),
      limit: parseOptionalInt(searchParams.get("limit")),
    });

    const data = await searchRestaurants(userId, input);
    return NextResponse.json(data);
  } catch (error) {
    return handleRouteError(error, "Unable to search restaurants.");
  }
}
