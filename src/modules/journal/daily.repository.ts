import type { Prisma, PrismaClient } from "@prisma/client";
import { dateOnlyToUtc } from "../../config/clock";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export const entryRelations = { tools: { select: { toolCode: true } } } as const;

// Journal repository primitives: every lookup is scoped to an authenticated owner and local calendar date.
export const findEntry = (client: DbClient, userId: string, date: string) => client.dailyEntry.findUnique({
  where: { userId_entryDate: { userId, entryDate: dateOnlyToUtc(date) } },
  include: entryRelations,
});
