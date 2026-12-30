import type { Prisma, PrismaClient } from "@prisma/client";
import { dateOnlyToUtc } from "../../config/clock";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export const findEntry = (client: DbClient, userId: string, date: string) => client.dailyEntry.findUnique({
  where: { userId_entryDate: { userId, entryDate: dateOnlyToUtc(date) } },
  include: { tools: { include: { tool: true } } },
});
