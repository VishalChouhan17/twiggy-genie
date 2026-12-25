import type { AuthInfo } from "@modelcontextprotocol/server";
import { verifyAccessToken } from "@/lib/auth";

export async function verifyMcpBearerToken(
  _request: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  if (!bearerToken) {
    return undefined;
  }

  try {
    const payload = await verifyAccessToken(bearerToken);
    return {
      token: bearerToken,
      clientId: payload.userId,
      scopes: ["twiggy:order"],
      expiresAt: payload.expiresAt,
      extra: {
        userId: payload.userId,
        email: payload.email,
      },
    };
  } catch {
    return undefined;
  }
}
