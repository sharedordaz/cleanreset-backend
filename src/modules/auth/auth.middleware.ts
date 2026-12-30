import type { NextFunction, Request, Response } from "express";
import { prisma } from "../../config/prisma";
import { systemClock } from "../../config/clock";
import { ApiError } from "../../shared/api-error";
import { hashToken } from "./session.repository";

// Authentication boundary for protected routes.
export async function requireAuth(request: Request, _response: Response, next: NextFunction) {
  try {
    const header = request.header("authorization");

    // Accept only the bearer format; malformed, missing, or extra credentials become 401.
    const match = header?.match(/^Bearer ([A-Za-z0-9_-]{40,})$/);
    if (!match) throw new ApiError(401, "UNAUTHENTICATED");

    // The database stores a SHA-256 digest, never the original bearer token.
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(match[1]!) },
      select: { id: true, userId: true, expiresAt: true, revokedAt: true },
    });

    // Expired and revoked sessions are both unusable and should trigger fresh login.
    if (!session || session.revokedAt || session.expiresAt <= systemClock()) throw new ApiError(401, "UNAUTHENTICATED");

    // Attach only stable identifiers used by services. Never attach password, email, or the bearer secret.
    request.auth = { userId: session.userId, sessionId: session.id };
    next();
  } catch (error) {
    next(error);
  }
}

export function authenticated(request: Request): { userId: string; sessionId: string } {
  // This guard makes route code fail closed if authentication middleware was accidentally omitted.
  if (!request.auth) throw new ApiError(401, "UNAUTHENTICATED");
  return request.auth;
}
