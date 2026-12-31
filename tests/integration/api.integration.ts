import { execFileSync } from "node:child_process";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import type { Express } from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import argon2 from "argon2";
import { startLocalPostgres } from "./local-postgres";

const local = process.env.RUN_LOCAL_POSTGRES === "1";
const enabled = local || process.env.RUN_TESTCONTAINERS === "1";
describe.skipIf(!enabled)("PostgreSQL-backed API acceptance", () => {
  let container: StartedPostgreSqlContainer;
  let cluster: ReturnType<typeof startLocalPostgres> | undefined;
  let app: Express;
  let db: typeof import("../../src/config/prisma").prisma;

  beforeAll(async () => {
    if (local) {
      cluster = startLocalPostgres();
      process.env.DATABASE_URL = cluster.url;
    } else {
      container = await new PostgreSqlContainer("postgres:17-alpine").start();
      process.env.DATABASE_URL = container.getConnectionUri();
    }
    process.env.NODE_ENV = "test";
    execFileSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", env: process.env });
    const [{ createApp }, prismaModule] = await Promise.all([
      import("../../src/app"), import("../../src/config/prisma"),
    ]);
    app = createApp();
    db = prismaModule.prisma;
  }, 120_000);

  afterAll(async () => {
    try {
      if (db) await db.$disconnect();
    } finally {
      cluster?.stop();
      if (container) await container.stop();
    }
  });

  const password = "a-secure-test-password";
  const createAccount = (name: string) => request(app).post("/api/v1/register").send({
    username: name, displayName: name, email: `${name}@example.test`, password, timeZone: "UTC",
  }).expect(201);

  it("isolates entries between accounts and rejects a revoked session", async () => {
    const [alice, bob] = await Promise.all([createAccount("alice"), createAccount("bob")]);
    const day = new Date().toISOString().slice(0, 10);
    const saved = await request(app).put(`/api/v1/daily/${day}`).set("Authorization", `Bearer ${alice.body.token}`).send({
      relapseLevel: "safe", journal: "test record", usedTools: ["breathing"], version: 0,
    });
    expect(saved.status).toBe(201);
    expect((await request(app).get(`/api/v1/daily/${day}`).set("Authorization", `Bearer ${bob.body.token}`)).status).toBe(404);
    expect((await request(app).post("/api/v1/logout").set("Authorization", `Bearer ${alice.body.token}`)).status).toBe(204);
    expect((await request(app).get("/api/v1/me").set("Authorization", `Bearer ${alice.body.token}`)).status).toBe(401);
  });

  it("preserves retired tools, rejects reattaching them and handles duplicate submissions", async () => {
    const account = await createAccount("journal");
    const auth = `Bearer ${account.body.token}`;
    const url = "/api/v1/daily/2024-02-29";
    const entry = { relapseLevel: "safe", journal: "first", usedTools: ["walk", "grounding"], version: 0 };
    const save = (changes: Partial<typeof entry>) =>
      request(app).put(url).set("Authorization", auth).send({ ...entry, ...changes });
    const first = await save({}).expect(201);
    expect(first.body).toMatchObject({ version: 1, usedTools: ["grounding", "walk"] });
    await save({ usedTools: ["grounding", "walk"] }).expect(200, first.body);

    await db.tool.update({ where: { code: "walk" }, data: { active: false } });
    try {
      const edited = await save({ version: 1, journal: "edited", usedTools: ["walk", "breathing"] }).expect(200);
      expect(edited.body).toMatchObject({ id: first.body.id, version: 2, usedTools: ["breathing", "walk"] });
      await request(app).get(url).set("Authorization", auth).expect(200, edited.body);
      const cleared = await save({ version: 2, usedTools: [] }).expect(200);
      await save({ version: 3 }).expect(400, { code: "INVALID_TOOL", field: "usedTools" });
      await request(app).get("/api/v1/daily").set("Authorization", auth)
        .expect(200, { items: [cleared.body], nextBefore: null });
    } finally {
      await db.tool.update({ where: { code: "walk" }, data: { active: true } });
    }
  });

  it("allows one winner for competing edits and returns the persisted version on retry", async () => {
    const account = await createAccount("writes");
    const auth = `Bearer ${account.body.token}`;
    const url = "/api/v1/daily/2024-01-01";
    const save = (journal: string, version: number) => request(app).put(url).set("Authorization", auth)
      .send({ journal, version, relapseLevel: "safe", usedTools: ["breathing"] });
    const creates = await Promise.all([save("first", 0), save("first", 0)]);
    expect(creates.map(r => r.status).sort()).toEqual([200, 201]);
    const edits = await Promise.all([save("one", 1), save("two", 1)]);
    expect(edits.map(r => r.status).sort()).toEqual([200, 409]);
    const winner = edits.find(r => r.status === 200)!.body;
    expect(winner.version).toBe(2);
    await save(winner.journal, 1).expect(200, winner);
    await request(app).get(url).set("Authorization", auth).expect(200, winner);
  });

  it("accepts only one of two password changes using the same previous password", async () => {
    const account = await createAccount("competing");
    const change = (newPassword: string) => request(app).put("/api/v1/me/password")
      .set("Authorization", `Bearer ${account.body.token}`).send({ currentPassword: password, newPassword });
    const attempts = await Promise.all([change("first-new-password"), change("second-new-password")]);
    expect(attempts.map(r => r.status).sort()).toEqual([204, 401]);
    const winner = attempts[0].status === 204 ? "first-new-password" : "second-new-password";
    await request(app).post("/api/v1/login").send({ email: "competing@example.test", password: winner }).expect(200);
  });

  it("rejects a login verified before password rotation and revokes existing sessions", async () => {
    const account = await createAccount("rotate");
    const auth = `Bearer ${account.body.token}`;
    const newPassword = "updated-test-password";
    const login = (password: string) => request(app).post("/api/v1/login")
      .send({ email: "rotate@example.test", password });
    const second = await login(password).expect(200);

    // Force rotation between the login's successful password check and its session insert.
    const verify = argon2.verify;
    const spy = vi.spyOn(argon2, "verify").mockImplementationOnce(async (...args) => {
      const result = await verify(...args);
      await request(app).put("/api/v1/me/password").set("Authorization", auth)
        .send({ currentPassword: password, newPassword }).expect(204);
      return result;
    });
    try {
      await login(password).expect(401, { code: "INVALID_CREDENTIALS" });
    } finally {
      spy.mockRestore();
    }
    await request(app).get("/api/v1/me").set("Authorization", auth).expect(401);
    await request(app).get("/api/v1/me").set("Authorization", `Bearer ${second.body.token}`).expect(401);
    const fresh = await login(newPassword).expect(200);
    await request(app).delete("/api/v1/me").set("Authorization", `Bearer ${fresh.body.token}`)
      .send({ currentPassword: newPassword }).expect(204);
  });
});
