import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { ApiError } from "./api-error";

export const errorMiddleware: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ApiError) {
    response.status(error.status).json(error.field ? { code: error.code, field: error.field } : { code: error.code });
    return;
  }
  if (error instanceof ZodError) {
    const field = error.issues[0]?.path.join(".");
    response.status(400).json(field ? { code: "INVALID_REQUEST", field } : { code: "INVALID_REQUEST" });
    return;
  }
  if (error?.type === "entity.parse.failed") {
    response.status(400).json({ code: "INVALID_REQUEST" });
    return;
  }
  if (error && typeof error === "object" && "type" in error && error.type === "entity.too.large") {
    response.status(413).json({ code: "PAYLOAD_TOO_LARGE" });
    return;
  }
  // Central error boundary: never reveal Prisma, stack, SQL, credentials, or journal details to clients.
  response.status(500).json({ code: "INTERNAL_ERROR" });
};
