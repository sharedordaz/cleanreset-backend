import argon2 from "argon2";
import { DateTime } from "luxon";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { systemClock } from "../../config/clock";
import { ApiError } from "../../shared/api-error";

// Account use cases and public profile projection.

const publicUser = {
  id: true, username: true, displayName: true, email: true, createdAt: true,
  timeZone: true, reminderTime: true, plan: true, premiumExpiresAt: true,
} as const;

function accountError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
    throw new ApiError(409, "USERNAME_TAKEN", "username");
  throw error;
}

function profile(user: Awaited<ReturnType<typeof findUser>>) {
  // Lifetime is always premium. Monthly/annual expire exactly at their timestamp; equality is expired.
  const premium = user.plan === "lifetime" ||
    ((user.plan === "monthly" || user.plan === "annual") && user.premiumExpiresAt !== null && user.premiumExpiresAt > systemClock());

  return {
    // Explicit field projection prevents passwordHash, internal IDs, or relation objects from escaping.
    id: user.id, username: user.username, displayName: user.displayName, email: user.email,
    createdAt: user.createdAt.toISOString(), timeZone: user.timeZone,
    reminderTime: user.reminderTime
      ? `${String(user.reminderTime.getUTCHours()).padStart(2, "0")}:${String(user.reminderTime.getUTCMinutes()).padStart(2, "0")}`
      : null,
    plan: user.plan, isPremium: premium, premiumExpiresAt: user.premiumExpiresAt?.toISOString() ?? null,
  };
}

async function findUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUser });
  if (!user) throw new ApiError(401, "UNAUTHENTICATED");
  return user;
}

export async function getMe(userId: string) { return profile(await findUser(userId)); }

export async function patchMe(userId: string, input: {
  displayName?: string | undefined; username?: string | undefined; timeZone?: string | undefined; reminderTime?: string | null | undefined;
}) {
  // Start with only server-managed updatedAt; add only fields the client submitted.
  const data: { displayName?: string; username?: string; timeZone?: string; reminderTime?: Date | null; updatedAt: Date } = { updatedAt: systemClock() };
  if (input.displayName !== undefined) data.displayName = input.displayName;
  if (input.username !== undefined) data.username = input.username;
  if (input.timeZone !== undefined) {
    if (!DateTime.now().setZone(input.timeZone).isValid) throw new ApiError(400, "INVALID_TIME_ZONE", "timeZone");
    data.timeZone = input.timeZone;
  }

  // reminderTime:null removes the preference; an HH:mm string is stored at UTC midnight for Prisma TIME(0).
  if (Object.hasOwn(input, "reminderTime")) {
    data.reminderTime = input.reminderTime === null ? null : new Date(`1970-01-01T${input.reminderTime}:00.000Z`);
  }
  try {
    const user = await prisma.user.update({ where: { id: userId }, data, select: publicUser });
    return profile(user);
  } catch (error) { return accountError(error); }
}

async function verifiedPasswordHash(userId: string, currentPassword: string) {
  const account = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!account || !(await argon2.verify(account.passwordHash, currentPassword).catch(() => false))) throw new ApiError(401, "INVALID_CREDENTIALS");
  return account.passwordHash;
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const verifiedHash = await verifiedPasswordHash(userId, currentPassword);
  const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  const now = systemClock();

  // Only the first rotation using this verified hash can succeed.
  await prisma.$transaction(async (tx) => {
    const changed = await tx.user.updateMany({
      where: { id: userId, passwordHash: verifiedHash }, data: { passwordHash, updatedAt: now },
    });
    if (!changed.count) throw new ApiError(401, "INVALID_CREDENTIALS");
    await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
  });
}

export async function deleteAccount(userId: string, currentPassword: string) {
  const passwordHash = await verifiedPasswordHash(userId, currentPassword);

  // Foreign keys cascade sessions and journal rows; tools remain as shared catalog records.
  const deleted = await prisma.user.deleteMany({ where: { id: userId, passwordHash } });
  if (!deleted.count) throw new ApiError(401, "INVALID_CREDENTIALS");
}
