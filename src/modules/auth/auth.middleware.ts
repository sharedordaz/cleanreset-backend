import type { NextFunction, Request, Response } from "express";
import { prisma } from "../../config/prisma";
import { systemClock } from "../../config/clock";
import { ApiError } from "../../shared/api-error";
import { hashToken } from "./session.repository";

export async function requireAuth(request: Request, _response: Response, next: NextFunction) {
  try {
    const header = request.header("authorization");
    const match = header?.match(/^Bearer ([A-Za-z0-9_-]{40,})$/);
    if (!match) throw new ApiError(401, "UNAUTHENTICATED");
    const session = await prisma.session.findUnique({ where: { tokenHash: hashToken(match[1]!) }, select: { id: true, userId: true, expiresAt: true, revokedAt: true } });
    if (!session || session.revokedAt || session.expiresAt <= systemClock()) throw new ApiError(401, "UNAUTHENTICATED");
    request.auth = { userId: session.userId, sessionId: session.id };
    next();
  } catch (error) {
    next(error);
  }
}

export function authenticated(request: Request): { userId: string; sessionId: string } {
  if (!request.auth) throw new ApiError(401, "UNAUTHENTICATED");
  return request.auth;
}
