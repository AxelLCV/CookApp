import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import request from "supertest";
import { recipeBody, startTestApp } from "./helpers.js";

const { app, prisma, french, english, createUser } = await startTestApp();
const alice = await createUser("alice");
const bob = await createUser("bob", english.id);

const ok = async (call: PromiseLike<any>, status: number) => {
  const res = await call;
  assert.equal(res.status, status, res.text);
  return res.body;
};
const publish = (slug: string, extra: object = {}) => ok(alice.call("post", "/recipes", recipeBody(slug, extra)), 201);
const as = (token: string) => (method: "get" | "post" | "patch" | "delete", url: string, body?: object) => {
  const req = request(app)[method](url).set("Authorization", `Bearer ${token}`);
  return body ? req.send(body) : req;
};
const PASSWORD = "first-password";
const signUp = (username: string) =>
  ok(request(app).post("/auth/register").send({ username, email: `${username}@example.com`, password: PASSWORD, deviceName: "Phone" }), 201);
const login = async (username: string, deviceName?: string) =>
  (await ok(request(app).post("/auth/login").send({ email: `${username}@example.com`, password: PASSWORD, deviceName }), 200)).token as string;

test("preferences", async () => {
  const empty = (await ok(bob.call("get", "/me/preferences"), 200)).result;
  assert.deepEqual(empty, { diets: [], allergies: [], unsuitableRecipes: "FLAG", defaultPortions: null, defaultHouseholdId: null, dislikedIngredients: [] });

  const { id } = (await ok(alice.call("post", "/households", { name: "Maison" }), 201)).result;
  await ok(bob.call("patch", "/me/preferences", { defaultHouseholdId: id }), 404);
  await ok(alice.call("post", `/households/${id}/members`, { username: "bob" }), 201);
  const saved = (await ok(bob.call("patch", "/me/preferences", { defaultHouseholdId: id, defaultPortions: 2, diets: ["VEGAN", "VEGAN"] }), 200)).result;
  assert.deepEqual([saved.defaultHouseholdId, saved.defaultPortions, saved.diets], [id, 2, ["VEGAN"]]);

  await ok(bob.call("patch", "/me/preferences", { dislikedIngredientIds: [999] }), 404);
  await ok(bob.call("patch", "/me/preferences", { defaultPortions: 0 }), 422);
  await ok(alice.call("delete", `/households/${id}/members/${bob.id}`), 204);
  assert.equal((await ok(bob.call("get", "/me/preferences"), 200)).result.defaultHouseholdId, null);
});

test("cooking history is private and outlives the recipe", async () => {
  await publish("gratin");
  const cook = (body?: object) => bob.call("post", "/recipes/gratin/cooked", body);
  await ok(cook(), 201);
  const { result: first } = await ok(cook({ cookedAt: "2026-12-01", portions: 6, note: "Moins de sel" }), 201);
  assert.deepEqual([first.recipeName, first.recipe.slug, first.cookedAt], ["gratin", "gratin", "2026-12-01T00:00:00.000Z"]);
  await ok(cook({ cookedAt: "2999-01-01" }), 422);
  await ok(cook({ cookedAt: null }), 422);

  const recipe = (await ok(bob.call("get", "/recipes/gratin"), 200)).result;
  assert.equal(recipe.timesCooked, 2);
  assert.notEqual(recipe.lastCookedAt, first.cookedAt);
  assert.equal((await ok(alice.call("get", "/recipes/gratin"), 200)).result.timesCooked, 0);
  assert.equal((await ok(bob.call("get", "/recipes?cookedByMe=true"), 200)).data.length, 1);

  await ok(alice.call("patch", `/me/cooked/${first.id}`, { note: "x" }), 404);
  await ok(alice.call("delete", `/me/cooked/${first.id}`), 404);
  assert.equal((await ok(alice.call("get", "/me/cooked"), 200)).result.length, 0);
  assert.equal((await ok(bob.call("patch", `/me/cooked/${first.id}`, { note: "Parfait" }), 200)).result.note, "Parfait");

  await ok(alice.call("patch", "/recipes/gratin", { isPublished: false, name: "Secret" }), 200);
  assert.deepEqual((await ok(bob.call("get", "/me/cooked"), 200)).result.map((entry: any) => [entry.recipeName, entry.recipe]), [["gratin", null], ["gratin", null]]);
  await ok(alice.call("delete", "/recipes/gratin"), 204);
  const { result, meta } = await ok(bob.call("get", "/me/cooked?limit=1&page=2"), 200);
  assert.deepEqual([meta.total, result[0].note, result[0].recipe], [2, "Parfait", null]);
  await ok(bob.call("delete", `/me/cooked/${first.id}`), 204);
});

test("collections are private lists of recipes", async () => {
  await publish("buche", { images: ["https://example.com/1.jpg", "https://example.com/2.jpg"] });
  await publish("dinde");
  const { id } = (await ok(bob.call("post", "/collections", { name: "Noël" }), 201)).result;
  await ok(bob.call("post", "/collections", { name: "noël" }), 409);
  await ok(alice.call("post", "/collections", { name: "Noël" }), 201);
  for (const slug of ["buche", "buche", "dinde"]) await ok(bob.call("put", `/collections/${id}/recipes/${slug}`), 204);
  await ok(bob.call("put", `/collections/${id}/recipes/nothing`), 404);
  await ok(alice.call("put", `/collections/${id}/recipes/dinde`), 404);
  await ok(alice.call("patch", `/collections/${id}`, { name: "Volé" }), 404);
  await ok(alice.call("delete", `/collections/${id}`), 404);

  const [mine] = (await ok(bob.call("get", "/collections"), 200)).result;
  assert.deepEqual([mine.name, mine.recipeCount, mine.coverImages], ["Noël", 2, ["https://example.com/1.jpg"]]);
  const inside = async (user = bob) => (await ok(user.call("get", `/recipes?collectionId=${id}`), 200)).data.map((recipe: any) => recipe.slug).sort();
  assert.deepEqual(await inside(), ["buche", "dinde"]);
  assert.deepEqual(await inside(alice), []);
  assert.deepEqual((await ok(bob.call("get", "/recipes/buche"), 200)).result.collectionIds, [id]);

  await ok(alice.call("patch", "/recipes/dinde", { isPublished: false }), 200);
  assert.equal((await ok(bob.call("get", "/collections"), 200)).result[0].recipeCount, 1);
  for (let i = 0; i < 2; i++) await ok(bob.call("delete", `/collections/${id}/recipes/buche`), 204);
  assert.deepEqual(await inside(), []);
  await ok(bob.call("patch", `/collections/${id}`, { name: "Fêtes" }), 200);
  await ok(bob.call("delete", `/collections/${id}`), 204);
});

test("the public profile shows no private data", async () => {
  await ok(alice.call("patch", "/auth", { bio: "J'aime le beurre", avatar: "https://example.com/me.jpg" }), 200);
  await ok(alice.call("patch", "/auth", { avatar: "javascript:alert(1)" }), 422);
  const { result } = await ok(bob.call("get", `/users/${alice.id}`), 200);
  assert.deepEqual(Object.keys(result).sort(), ["avatar", "bio", "createdAt", "id", "recipeCount", "username"]);
  assert.equal(result.recipeCount, 1);
  await ok(bob.call("get", "/users/nobody"), 404);
});

test("each connected device can be signed out", async () => {
  const { token: phone } = await signUp("carol");
  const laptop = as(await login("carol", "Laptop"));
  const { result } = await ok(laptop("get", "/auth/sessions"), 200);
  assert.deepEqual(result.map((session: any) => [session.deviceName, session.isCurrent]).sort(), [["Laptop", true], ["Phone", false]]);
  const phoneId = result.find((session: any) => session.deviceName === "Phone").id;

  await ok(bob.call("delete", `/auth/sessions/${phoneId}`), 404);
  await ok(laptop("delete", `/auth/sessions/${phoneId}`), 204);
  await ok(as(phone)("get", "/auth"), 401);
  await ok(laptop("get", "/auth"), 200);
  await ok(laptop("post", "/auth/logout"), 204);
  await ok(laptop("get", "/auth"), 401);
});

test("changing the password or signing out everywhere ends every session", async () => {
  const { token } = await signUp("dan");
  const other = as(await login("dan"));
  const { token: fresh } = await ok(as(token)("post", "/auth/password", { currentPassword: PASSWORD, newPassword: "second-password" }), 200);
  await ok(other("get", "/auth"), 401);
  assert.equal((await ok(as(fresh)("get", "/auth/sessions"), 200)).result.length, 1);
  await ok(as(fresh)("post", "/auth/logout-everywhere"), 204);
  assert.equal(await prisma.userSession.count({ where: { user: { username: "dan" } } }), 0);
});

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("the email address can be confirmed with a code", async () => {
  const eve = as((await signUp("eve")).token);
  assert.equal((await ok(eve("post", "/auth/email/send-code"), 503)).error.code, "EMAIL_NOT_CONFIGURED");

  process.env.RESEND_API_KEY = "test-key";
  process.env.EMAIL_FROM = "Weekcook <hello@example.com>";
  const sent: any[] = [];
  let works = false;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    if (works) sent.push(JSON.parse(String(init.body)));
    return new Response("{}", { status: works ? 200 : 500 });
  }) as typeof fetch;
  await ok(eve("post", "/auth/email/send-code"), 502);
  works = true;
  await ok(eve("post", "/auth/email/send-code"), 200);
  await ok(eve("post", "/auth/email/send-code"), 429);
  assert.deepEqual(sent[0].to, ["eve@example.com"]);

  const code = /\d{6}/.exec(sent[0].subject)![0];
  const wrong = code === "000000" ? "000001" : "000000";
  await ok(eve("post", "/auth/email/confirm", { code: "12" }), 422);
  await ok(eve("post", "/auth/email/confirm", { code: wrong }), 422);
  await ok(eve("post", "/auth/email/confirm", { code }), 200);
  assert.ok((await ok(eve("get", "/auth"), 200)).emailVerifiedAt);
  await ok(eve("post", "/auth/email/send-code"), 409);

  // A new address has to be confirmed too, and an old code doesn't work for it.
  await ok(eve("patch", "/auth", { email: "eve2@example.com", currentPassword: PASSWORD }), 200);
  assert.equal((await ok(eve("get", "/auth"), 200)).emailVerifiedAt, null);
  await ok(eve("post", "/auth/email/send-code"), 200);
  const second = /\d{6}/.exec(sent[1].subject)![0];
  await ok(eve("patch", "/auth", { email: "eve3@example.com", currentPassword: PASSWORD }), 200);
  await ok(eve("post", "/auth/email/confirm", { code: second }), 422);

  // Five wrong tries, and even the right code is refused.
  await ok(eve("post", "/auth/email/send-code"), 200);
  const third = /\d{6}/.exec(sent[2].subject)![0];
  const bad = third === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) await ok(eve("post", "/auth/email/confirm", { code: bad }), 422);
  await ok(eve("post", "/auth/email/confirm", { code: third }), 422);
});

test("deleting an account removes all of this", async () => {
  const { token, user } = await signUp("fred");
  const fred = as(token);
  await ok(fred("post", "/collections", { name: "A" }), 201);
  await ok(fred("post", "/recipes/buche/cooked"), 201);
  await ok(fred("delete", "/auth", { password: PASSWORD }), 204);
  for (const table of [prisma.userSession, prisma.collection, prisma.cookedRecipe] as any[]) {
    assert.equal(await table.count({ where: { userId: user.id } }), 0);
  }
  assert.ok(french.id);
});
