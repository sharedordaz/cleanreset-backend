import { z } from "zod";

// Strict account request schemas with normalized usernames and bounded text fields.

export const patchAccountSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  username: z.string().trim().min(1).max(40).transform((value) => value.toLowerCase()).optional(),
  timeZone: z.string().trim().min(1).max(100).optional(),
  reminderTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one field is required");

export const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
}).strict();

export const deleteAccountSchema = z.object({ currentPassword: z.string().min(1).max(128) }).strict();
