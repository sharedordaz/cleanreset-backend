import { Router } from "express";
import { authenticated, requireAuth } from "../auth/auth.middleware";
import { deleteAccountSchema, passwordSchema, patchAccountSchema } from "./account.schemas";
import { changePassword, deleteAccount, getMe, patchMe } from "./account.service";

export const accountRouter = Router();
// Protected profile and account operations.
accountRouter.use(requireAuth);

accountRouter.get("/", async (request, response) => response.json(await getMe(authenticated(request).userId)));
accountRouter.patch("/", async (request, response) => {
  const input = patchAccountSchema.parse(request.body);
  response.json(await patchMe(authenticated(request).userId, input));
});
accountRouter.put("/password", async (request, response) => {
  const input = passwordSchema.parse(request.body);
  await changePassword(authenticated(request).userId, input.currentPassword, input.newPassword);
  response.status(204).end();
});
accountRouter.delete("/", async (request, response) => {
  const input = deleteAccountSchema.parse(request.body);
  await deleteAccount(authenticated(request).userId, input.currentPassword);
  response.status(204).end();
});
