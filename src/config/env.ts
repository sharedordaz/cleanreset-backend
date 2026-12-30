import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().or(z.string().startsWith("postgresql://")),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(60).default(604800),
  CORS_ORIGINS: z.string().default("http://localhost:8081"),
  JSON_BODY_LIMIT: z.string().default("128kb"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid server environment configuration", parsed.error.issues.map(({ path, code }) => ({ path, code })));
  throw new Error("Invalid server environment configuration");
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
};
