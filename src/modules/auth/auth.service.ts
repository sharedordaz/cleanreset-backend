import argon2 from "argon2";
import { DateTime } from "luxon";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { systemClock } from "../../config/clock";
import { ApiError } from "../../shared/api-error";
import { insertSession } from "./session.repository";
import type { LoginInput, RegisterInput } from "./auth.schemas";

function prismaCode(error: unknown): string | undefined {
  return error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
}

function conflictTarget(error: unknown): string {
  const target = error instanceof Prisma.PrismaClientKnownRequestError ? error.meta?.target : undefined;
  const values = Array.isArray(target) ? target.join("_") : String(target ?? "");
  return values.includes("email") ? "email" : "username";
}

export async function register(input: RegisterInput) {
  if (!DateTime.now().setZone(input.timeZone).isValid) throw new ApiError(400, "INVALID_TIME_ZONE", "timeZone");
  const now = systemClock();
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: {
        id: randomUUID(), username: input.username, displayName: input.displayName,
        email: input.email, passwordHash: await argon2.hash(input.password, { type: argon2.argon2id }),
        timeZone: input.timeZone, plan: "free", createdAt: now, updatedAt: now,
      }, select: { id: true } });
      const session = await insertSession(tx, user.id, env.SESSION_TTL_SECONDS, now);
      return session;
    });
  } catch (error) {
    if (prismaCode(error) === "P2002") {
      const field = conflictTarget(error);
      throw new ApiError(409, field === "email" ? "EMAIL_TAKEN" : "USERNAME_TAKEN", field);
    }
    throw error;
  }
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true, passwordHash: true } });
  const passwordMatches = user ? await argon2.verify(user.passwordHash, input.password).catch(() => false) : false;
  if (!user || !passwordMatches) throw new ApiError(401, "INVALID_CREDENTIALS");
  return insertSession(prisma, user.id, env.SESSION_TTL_SECONDS, systemClock());
}

export async function logout(sessionId: string) {
  await prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: systemClock() } });
}
