import assert from "node:assert/strict";
import { test } from "node:test";
import request from "supertest";
import { startTestApp } from "./helpers.js";

const { app, french } = await startTestApp();

const register = (username: string) =>
  request(app).post("/auth/register").send({ username, email: `${username}@example.com`, password: "correct-password", languageId: french.id });
const login = (username: string, password: string) =>
  request(app).post("/auth/login").send({ email: `${username}@example.com`, password });

test("successful logins never count against the limit", async () => {
  assert.equal((await register("carol")).status, 201);
  for (let i = 0; i < 12; i++) {
    assert.equal((await login("carol", "correct-password")).status, 200);
  }
});

test("an account is locked for a while after 10 wrong passwords, without affecting others", async () => {
  await register("dave");
  for (let i = 0; i < 10; i++) {
    assert.equal((await login("dave", "wrong-password")).status, 401);
  }
  const blocked = await login("dave", "correct-password");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, "TOO_MANY_REQUESTS");
  assert.ok(blocked.headers["retry-after"]);
  assert.equal((await login("carol", "correct-password")).status, 200);
});

test("one address can't create accounts endlessly", async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 21; i++) {
    statuses.push((await request(app).post("/auth/register").send({})).status);
  }
  assert.equal(statuses.at(-1), 429);
});

test("security headers are set, and photos can still be shown in the app", async () => {
  const { headers } = await request(app).get("/health");
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(headers["x-powered-by"], undefined);
  assert.equal(headers["cross-origin-resource-policy"], "cross-origin");
});
