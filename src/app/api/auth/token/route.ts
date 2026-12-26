import { NextResponse } from "next/server";
import { prisma } from "@/db/client";
import { signAccessToken } from "@/lib/auth";
import { getSessionUserId } from "@/lib/session";

export async function GET(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
  if (!user) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const token = await signAccessToken({ userId: user.id, email: user.email });
  const origin = new URL(request.url).origin;
  const mcpUrl =
    process.env.MCP_RESOURCE_URL ??
    (process.env.APP_URL ? `${new URL(process.env.APP_URL).origin}/mcp` : `${origin}/mcp`);

  return NextResponse.json({
    token,
    mcpUrl,
  });
}
