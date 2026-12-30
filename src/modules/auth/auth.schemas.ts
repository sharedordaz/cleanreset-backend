import { z } from "zod";

// Strict request schemas for public authentication; unknown fields are rejected.
export const registerSchema = z.object({
  username: z.string().trim().min(1).max(40).transform((value) => value.toLowerCase()),
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12).max(128),
  timeZone: z.string().trim().min(1).max(100),
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
}).strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
