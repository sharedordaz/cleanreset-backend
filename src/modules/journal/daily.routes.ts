import { Router } from "express";
import { authenticated, requireAuth } from "../auth/auth.middleware";
import { dateSchema, saveEntrySchema } from "./daily.schemas";
import { getDay, saveDay } from "./daily.service";

export const dailyRouter = Router();
dailyRouter.use(requireAuth);
dailyRouter.get("/:date", async (request, response) => {
  const date = dateSchema.parse(request.params.date);
  response.json(await getDay(authenticated(request).userId, date));
});
dailyRouter.put("/:date", async (request, response) => {
  const date = dateSchema.parse(request.params.date);
  const input = saveEntrySchema.parse(request.body);
  const result = await saveDay(authenticated(request).userId, date, input);
  response.status(result.status).json(result.entry);
});
