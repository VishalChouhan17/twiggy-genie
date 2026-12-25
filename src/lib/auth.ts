import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { requireEnv } from "./env";

export type AccessTokenPayload = {
  userId: string;
  email: string;
};

function getJwtSecret() {
  return new TextEncoder().encode(requireEnv("JWT_SECRET"));
}

export async function signAccessToken(payload: AccessTokenPayload) {
  return new SignJWT({ email: payload.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuer("twiggy-genie")
    .setAudience("twiggy-mcp")
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, getJwtSecret(), {
    issuer: "twiggy-genie",
    audience: "twiggy-mcp",
  });

  if (!payload.sub || typeof payload.email !== "string") {
    throw new Error("Invalid access token payload.");
  }

  return {
    userId: payload.sub,
    email: payload.email,
    expiresAt: payload.exp,
  };
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}
