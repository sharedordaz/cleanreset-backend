import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import { prisma } from "../../config/prisma";
import { dateOnlyToUtc, localToday, systemClock, utcToDateOnly } from "../../config/clock";
import { ApiError } from "../../shared/api-error";
import { entryRelations, findEntry } from "./daily.repository";
import type { SaveEntryInput } from "./daily.types";

class WriteConflict extends Error { }

function sameContent(row: NonNullable<Awaited<ReturnType<typeof findEntry>>>, input: SaveEntryInput) {
  // The request schema and association primary key both guarantee unique codes.
  if (row.relapseLevel !== input.relapseLevel || row.journal !== input.journal ||
      row.tools.length !== input.usedTools.length) return false;
  const requested = new Set(input.usedTools);
  return row.tools.every(({ toolCode }) => requested.has(toolCode));
}

export function toEntry(row: NonNullable<Awaited<ReturnType<typeof findEntry>>>) {
  // Prisma exposes database BIGINT as BigInt, but JSON and JavaScript consumers require a safe number.
  const version = Number(row.version);
  if (!Number.isSafeInteger(version)) throw new Error("Entry version exceeds JSON safe integer range");

  // Project only public fields: the owner ID and internal relation records never leave the API.
  return {
    id: row.id, date: utcToDateOnly(row.entryDate), relapseLevel: row.relapseLevel,
    journal: row.journal, usedTools: row.tools.map(({ toolCode }) => toolCode).sort(),
    version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getDay(userId: string, date: string) {
  const row = await findEntry(prisma, userId, date);
  if (!row) throw new ApiError(404, "ENTRY_NOT_FOUND");
  return toEntry(row);
}

export async function saveDay(userId: string, date: string, input: SaveEntryInput) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } });
  if (!user) throw new ApiError(401, "UNAUTHENTICATED");

  // Future dates are interpreted using the owner's IANA zone, not the server's locale.
  if (date > localToday(systemClock, user.timeZone)) throw new ApiError(400, "FUTURE_DATE", "date");
  const now = systemClock();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await findEntry(tx, userId, date);

      // A retry with identical content succeeds even when the supplied version is stale.
      if (existing && sameContent(existing, input)) return { row: existing, created: false };
      if ((existing?.version ?? 0n) !== BigInt(input.version)) throw new WriteConflict();

      // Retired tools may stay attached. Only new associations need catalog validation.
      const oldCodes = new Set(existing?.tools.map(({ toolCode }) => toolCode));
      const added = input.usedTools.filter(code => !oldCodes.has(code));
      if (added.length) {
        const active = await tx.tool.count({ where: { code: { in: added }, active: true } });
        if (active !== added.length) throw new ApiError(400, "INVALID_TOOL", "usedTools");
      }

      const entryDate = dateOnlyToUtc(date);
      const data = { relapseLevel: input.relapseLevel, journal: input.journal, updatedAt: now };
      let row;
      if (existing) {
        // Check the version and return the new database values in the same statement.
        [row] = await tx.dailyEntry.updateManyAndReturn({
          where: { id: existing.id, userId, entryDate, version: existing.version },
          data: { ...data, version: { increment: 1n } },
        });
        if (!row) throw new WriteConflict();

        const requested = new Set(input.usedTools);
        const removed = [...oldCodes].filter(code => !requested.has(code));
        if (removed.length) {
          await tx.dailyEntryTool.deleteMany({ where: { entryId: row.id, toolCode: { in: removed } } });
        }
      } else {
        row = await tx.dailyEntry.create({
          data: { ...data, id: randomUUID(), userId, entryDate, version: 1n, createdAt: now },
        });
      }

      const entryId = row.id;
      if (added.length) {
        await tx.dailyEntryTool.createMany({ data: added.map(toolCode => ({ entryId, toolCode })) });
      }
      const tools = input.usedTools.map(toolCode => ({ toolCode }));
      return { row: { ...row, tools }, created: !existing };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { status: result.created ? 201 : 200, entry: toEntry(result.row) };
  } catch (error) {
    // Only uniqueness, stale-write, and transaction write races are re-read. Other database errors stay internal.
    const target = error instanceof Prisma.PrismaClientKnownRequestError ? error.meta?.target : undefined;
    const targetText = (Array.isArray(target) ? target.join("_") : String(target ?? "")).toLowerCase();
    const isEntryUniqueRace = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" &&
      (targetText.includes("entrydate") || targetText.includes("entry_date") || targetText.includes("daily_entries_user_date"));
    const isSerializationRace = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
    if (!(error instanceof WriteConflict) && !isEntryUniqueRace && !isSerializationRace) throw error;

    // Re-reading distinguishes a harmless duplicate submission from a real lost-update conflict.
    const current = await findEntry(prisma, userId, date);
    if (current && sameContent(current, input)) return { status: 200, entry: toEntry(current) };
    throw new ApiError(409, "ENTRY_CONFLICT");
  }
}

export async function history(userId: string, before: string | undefined, limit: number) {
  // limit + 1 tells us whether another row exists; entryDate < before makes before exclusive.
  const rows = await prisma.dailyEntry.findMany({
    where: { userId, ...(before ? { entryDate: { lt: dateOnlyToUtc(before) } } : {}) },
    orderBy: { entryDate: "desc" }, take: limit + 1, include: entryRelations,
  });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    items: page.map(toEntry),
    nextBefore: hasMore && page.length ? utcToDateOnly(page[page.length - 1]!.entryDate) : null,
  };
}

export async function calendar(userId: string, from: string, to: string) {
  // The inclusive interval is limited to 42 days and cannot be reversed.
  if (from > to || DateTime.fromISO(to).diff(DateTime.fromISO(from), "days").days! > 41)
    throw new ApiError(400, "INVALID_DATE_RANGE", "from");

  const rows = await prisma.dailyEntry.findMany({
    where: { userId, entryDate: { gte: dateOnlyToUtc(from), lte: dateOnlyToUtc(to) } },
    orderBy: { entryDate: "asc" }, select: { entryDate: true, relapseLevel: true },
  });

  // Calendar intentionally omits entries with no registered row and projects no journal text.
  return { days: rows.map((row) => ({ date: utcToDateOnly(row.entryDate), relapseLevel: row.relapseLevel })) };
}
