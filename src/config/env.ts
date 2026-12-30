import "dotenv/config";
import { z } from "zod";

// Environment boundary: load and validate configuration once before any route or database code executes.

const envSchema = z.object({
  // Development, test, and production behavior is explicit; unsafe values fail at startup.
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().or(z.string().startsWith("postgresql://")),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // Seven days is the default opaque-session lifetime, in seconds.
  SESSION_TTL_SECONDS: z.coerce.number().int().min(60).default(604800),
  CORS_ORIGINS: z.string().default("http://localhost:8081"),
  JSON_BODY_LIMIT: z.string().default("128kb"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Report only schema paths and issue categories, not the secret values themselves.
  console.error("Invalid server environment configuration", parsed.error.issues.map(({ path, code }) => ({ path, code })));
  throw new Error("Invalid server environment configuration");
}

export const env = {
  ...parsed.data,
  // CORS configuration is a comma-separated environment value; normalize it once for fast checks.
  corsOrigins: parsed.data.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
};
