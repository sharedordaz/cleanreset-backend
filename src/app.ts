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

// Application factory: builds Express without starting a network listener.
// Keeping app construction separate from listening makes HTTP testing and shutdown predictable.

export function createApp() {
  // Express 5 is stateful only while handling a request; requests do not rely on server-side sessions.
  const app = express();

  // Hide implementation details in generated response headers.
  app.disable("x-powered-by");

  // Helmet adds defensive browser headers. CORS explicitly accepts only configured web origins;
  // native mobile clients authenticate with Authorization and do not need cookies.
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigins.includes(origin)) callback(null, true);
      else callback(new ApiError(403, "ORIGIN_NOT_ALLOWED"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
  }));

  // Private journal and account responses must not be cached by browsers or proxies.
  app.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  // Parse only JSON and enforce the deployment-safe 128 KiB default body limit.
  app.use(express.json({ limit: env.JSON_BODY_LIMIT, strict: true }));

  // Health checks expose no account data and are suitable for container orchestration.
  app.get("/health", (_request, response) => response.json({ status: "ok" }));

  // Register public auth routes first, then mount protected account and feature routers.
  app.use("/api/v1", authRouter);
  app.use("/api/v1/me", accountRouter);
  app.use("/api/v1", progressRouter);
  app.use("/api/v1/daily", dailyRouter);
  app.use("/api/v1/tools", toolsRouter);

  // Any unmatched route is converted to the project's stable JSON error format.
  app.use((_request, _response, next) => next(new ApiError(404, "NOT_FOUND")));
  app.use(errorMiddleware);
  return app;
}
