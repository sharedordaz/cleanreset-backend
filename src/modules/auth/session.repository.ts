import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

export const hashToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");

export async function insertSession(client: Prisma.TransactionClient | PrismaClient, userId: string, ttlSeconds: number, now: Date) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  await client.session.create({
    data: { id: randomUUID(), userId, tokenHash: hashToken(token), expiresAt, createdAt: now },
  });
  return { token, expiresAt };
}
