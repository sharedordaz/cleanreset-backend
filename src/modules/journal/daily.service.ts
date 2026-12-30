import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import { prisma } from "../../config/prisma";
import { dateOnlyToUtc, localToday, systemClock, utcToDateOnly } from "../../config/clock";
import { ApiError } from "../../shared/api-error";
import { findEntry } from "./daily.repository";
import type { SaveEntryInput } from "./daily.types";

class WriteConflict extends Error { }

function sameContent(row: NonNullable<Awaited<ReturnType<typeof findEntry>>>, input: SaveEntryInput) {
  // Tool sets are compared as sorted arrays, ignoring UI/request ordering and ignoring version and timestamps.
  const codes = row.tools.map(({ toolCode }) => toolCode).sort();
  return row.relapseLevel === input.relapseLevel && row.journal === input.journal &&
    JSON.stringify(codes) === JSON.stringify([...input.usedTools].sort());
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

      // Version zero is create-only. A stale edit version or stale update conflicts unless content is identical.
      if (!existing && input.version !== 0) throw new WriteConflict();
      if (existing && input.version !== Number(existing.version)) {
        if (sameContent(existing, input)) return { row: existing, created: false };
        throw new WriteConflict();
      }

      // A repeated exact payload is an idempotent 200 and must not increment the version.
      if (existing && sameContent(existing, input)) return { row: existing, created: false };

      // Validate catalog codes before mutating. Retired tools remain usable only if already attached to this entry.
      const toolRows = input.usedTools.length ? await tx.tool.findMany({ where: { code: { in: input.usedTools } } }) : [];
      if (toolRows.length !== input.usedTools.length) throw new ApiError(400, "INVALID_TOOL", "usedTools");
      const oldCodes = new Set(existing?.tools.map(({ toolCode }) => toolCode) ?? []);
      if (toolRows.some((tool) => !tool.active && !oldCodes.has(tool.code))) throw new ApiError(400, "INVALID_TOOL", "usedTools");

      const entryId = existing?.id ?? randomUUID();
      if (!existing) {
        // Creation writes the entry and associations in the same serializable transaction.
        const row = await tx.dailyEntry.create({ data: {
          id: entryId, userId, entryDate: dateOnlyToUtc(date), relapseLevel: input.relapseLevel,
          journal: input.journal, version: 1n, createdAt: now, updatedAt: now,
        }, include: { tools: { include: { tool: true } } } });
        if (input.usedTools.length) await tx.dailyEntryTool.createMany({ data: input.usedTools.map((toolCode) => ({ entryId, toolCode })) });
        return { row: await findEntry(tx, userId, date) ?? row, created: true };
      }

      // updateMany atomically checks both owner/date and version; count zero means another write won.
      const changed = await tx.dailyEntry.updateMany({
        where: { id: existing.id, userId, entryDate: dateOnlyToUtc(date), version: BigInt(input.version) },
        data: { relapseLevel: input.relapseLevel, journal: input.journal, version: { increment: 1n }, updatedAt: now },
      });
      if (changed.count !== 1) throw new WriteConflict();

      // Replace the complete used-tool set so removed tools are detached and added tools are attached together.
      await tx.dailyEntryTool.deleteMany({ where: { entryId: existing.id } });
      if (input.usedTools.length) await tx.dailyEntryTool.createMany({ data: input.usedTools.map((toolCode) => ({ entryId: existing.id, toolCode })) });

      return { row: await findEntry(tx, userId, date) ?? existing, created: false };
    });
    return { status: result.created ? 201 : 200, entry: toEntry(result.row) };
  } catch (error) {
    // Only uniqueness, stale-write, and serializable transaction races are re-read. Other database errors stay internal.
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
    orderBy: { entryDate: "desc" }, take: limit + 1, include: { tools: { include: { tool: true } } },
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
