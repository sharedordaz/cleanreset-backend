import { Router } from "express";
import { authenticated, requireAuth } from "../auth/auth.middleware";
import { calendar, history } from "../journal/daily.service";
import { calendarQuerySchema, historyQuerySchema } from "../journal/daily.schemas";
import { getStats } from "./progress.service";

export const progressRouter = Router();
progressRouter.get("/stats", requireAuth, async (request, response) => response.json(await getStats(authenticated(request).userId)));
progressRouter.get("/calendar", requireAuth, async (request, response) => {
  const query = calendarQuerySchema.parse(request.query);
  response.json(await calendar(authenticated(request).userId, query.from, query.to));
});
progressRouter.get("/daily", requireAuth, async (request, response) => {
  const query = historyQuerySchema.parse(request.query);
  response.json(await history(authenticated(request).userId, query.before, query.limit));
});

// Protected progress and read-only journal-list routes.
