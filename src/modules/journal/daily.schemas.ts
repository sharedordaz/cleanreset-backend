import { z } from "zod";
import { DateTime } from "luxon";

export const levelSchema = z.enum(["safe", "trigger", "warning", "relapse"]);
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = DateTime.fromISO(value, { zone: "utc" });
  return parsed.isValid && parsed.toISODate() === value;
}, "Invalid calendar date");

export const saveEntrySchema = z.object({
  relapseLevel: levelSchema,
  journal: z.string().max(10000),
  usedTools: z.array(z.string().min(1).max(80)).max(100).refine((items) => new Set(items).size === items.length, "Duplicate tool codes"),
  version: z.number().int().safe().nonnegative(),
}).strict();

export const historyQuerySchema = z.object({
  before: dateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export const calendarQuerySchema = z.object({ from: dateSchema, to: dateSchema }).strict();
export const levelQuerySchema = z.object({ level: levelSchema.optional() }).strict();

// Strict validation for journal routes. Zod converts invalid input into stable field-aware API errors.
