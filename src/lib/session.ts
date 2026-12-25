import { cookies } from "next/headers";
import { verifyAccessToken } from "./auth";

export const SESSION_COOKIE = "twiggy_session";

export async function getSessionUserId() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }

  try {
    return (await verifyAccessToken(token)).userId;
  } catch {
    return null;
  }
}
