import { PrismaClient } from "@prisma/client";

// Shared Prisma singleton: reuse connections across routes and modules.
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});
