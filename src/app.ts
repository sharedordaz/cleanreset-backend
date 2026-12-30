import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env";
import { ApiError } from "./shared/api-error";
import { errorMiddleware } from "./shared/error.middleware";
import { authRouter } from "./modules/auth/auth.routes";
import { accountRouter } from "./modules/account/account.routes";
import { dailyRouter } from "./modules/journal/daily.routes";
import { progressRouter } from "./modules/progress/progress.routes";
import { toolsRouter } from "./modules/tools/tools.routes";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigins.includes(origin)) callback(null, true);
      else callback(new ApiError(403, "ORIGIN_NOT_ALLOWED"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
  }));
  app.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: env.JSON_BODY_LIMIT, strict: true }));
  app.get("/health", (_request, response) => response.json({ status: "ok" }));
  app.use("/api/v1", authRouter);
  app.use("/api/v1/me", accountRouter);
  app.use("/api/v1", progressRouter);
  app.use("/api/v1/daily", dailyRouter);
  app.use("/api/v1/tools", toolsRouter);
  app.use((_request, _response, next) => next(new ApiError(404, "NOT_FOUND")));
  app.use(errorMiddleware);
  return app;
}
