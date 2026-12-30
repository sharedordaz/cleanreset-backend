import { execFileSync } from "node:child_process";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import type { Express } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Opt-in HTTP/PostgreSQL acceptance test. It starts only when RUN_TESTCONTAINERS=1.
const enabled = process.env.RUN_TESTCONTAINERS === "1";
describe.skipIf(!enabled)("PostgreSQL-backed API acceptance", () => {
  let container: StartedPostgreSqlContainer;
  let app: Express;
  let db: typeof import("../../src/config/prisma").prisma;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:17-alpine").start();
    process.env.DATABASE_URL = container.getConnectionUri();
    process.env.NODE_ENV = "test";
    execFileSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", env: process.env });
    const [{ createApp }, prismaModule] = await Promise.all([
      import("../../src/app"), import("../../src/config/prisma"),
    ]);
    app = createApp();
    db = prismaModule.prisma;
  }, 120_000);

  afterAll(async () => {
    if (db) await db.$disconnect();
    if (container) await container.stop();
  });

  it("isolates entries between accounts and rejects a revoked session", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const createAccount = (name: string) => request(app).post("/api/v1/register").send({
      username: `${name}-${suffix}`, displayName: name, email: `${name}-${suffix}@example.test`,
      password: "a-secure-test-password", timeZone: "UTC",
    });
    const [alice, bob] = await Promise.all([createAccount("alice"), createAccount("bob")]);
    expect(alice.status).toBe(201);
    expect(bob.status).toBe(201);
    const day = new Date().toISOString().slice(0, 10);
    const saved = await request(app).put(`/api/v1/daily/${day}`).set("Authorization", `Bearer ${alice.body.token}`).send({
      relapseLevel: "safe", journal: "test record", usedTools: ["breathing"], version: 0,
    });
    expect(saved.status).toBe(201);
    expect((await request(app).get(`/api/v1/daily/${day}`).set("Authorization", `Bearer ${bob.body.token}`)).status).toBe(404);
    expect((await request(app).post("/api/v1/logout").set("Authorization", `Bearer ${alice.body.token}`)).status).toBe(204);
    expect((await request(app).get("/api/v1/me").set("Authorization", `Bearer ${alice.body.token}`)).status).toBe(401);
  });
});
