import { Router } from "express";
import { prisma } from "../../config/prisma";
import { levelQuerySchema } from "../journal/daily.schemas";
import { requireAuth } from "../auth/auth.middleware";

export const toolsRouter = Router();
toolsRouter.use(requireAuth);
toolsRouter.get("/", async (request, response) => {
  const { level } = levelQuerySchema.parse(request.query);
  const items = await prisma.tool.findMany({
    where: { active: true, ...(level ? { relapseLevel: level } : {}) },
    orderBy: { sortOrder: "asc" },
    select: { code: true, relapseLevel: true, title: true, description: true, icon: true },
  });
  response.json({ items });
});

// Protected catalog endpoint for tools selectable in the mobile journal.
// Explains authenticated active-tool filtering and stable sort order.
