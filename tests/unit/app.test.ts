import request from "supertest";
import { expect, it, vi } from "vitest";

const { findUnique } = vi.hoisted(() => {
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/test");
  return { findUnique: vi.fn() };
});
vi.mock("../../src/config/prisma", () => ({
  prisma: { session: { findUnique }, tool: { findMany: async () => [] } },
}));
import { createApp } from "../../src/app";

const app = createApp();

it("returns a client error for malformed JSON", async () => {
  await request(app).post("/api/v1/login").type("json").send("{")
    .expect(400, { code: "INVALID_REQUEST" });
});

it.each([["tools", 200], ["daily/invalid", 400]] as const)(
  "checks the session once for %s", async (path, status) => {
    findUnique.mockClear().mockResolvedValue({
      id: "session", userId: "user", expiresAt: new Date(Date.now() + 60000), revokedAt: null,
    });
    await request(app).get(`/api/v1/${path}`)
      .set("Authorization", "Bearer " + "a".repeat(43)).expect(status);
    expect(findUnique).toHaveBeenCalledTimes(1);
  },
);
