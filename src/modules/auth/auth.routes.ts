import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../shared/api-error";
import { authenticated, requireAuth } from "./auth.middleware";
import { loginSchema, registerSchema } from "./auth.schemas";
import { login, logout, register } from "./auth.service";

export const authRouter = Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_request, response) => response.status(429).json({ code: "RATE_LIMITED" }),
});

// Public authentication HTTP routes.

authRouter.post("/register", authLimiter, async (request, response) => {
  const input = registerSchema.parse(request.body);
  response.status(201).json(await register(input));
});

authRouter.post("/login", authLimiter, async (request, response) => {
  const input = loginSchema.parse(request.body);
  response.json(await login(input));
});

authRouter.post("/logout", requireAuth, async (request, response) => {
  const identity = authenticated(request);
  await logout(identity.sessionId);
  response.status(204).end();
});
