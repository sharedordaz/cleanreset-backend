import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

export const hashToken = (token: string): string =>
  // SHA-256 is appropriate for a high-entropy random token, unlike password hashing.
  createHash("sha256").update(token, "utf8").digest("hex");

export async function insertSession(client: Prisma.TransactionClient | PrismaClient, userId: string, ttlSeconds: number, now: Date) {
  // 32 random bytes create approximately 256 bits of bearer-secret entropy.
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  await client.session.create({
    data: { id: randomUUID(), userId, tokenHash: hashToken(token), expiresAt, createdAt: now },
  });

  // Only this response may expose the plaintext secret.
  return { token, expiresAt };
}
