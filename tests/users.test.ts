import assert from "node:assert/strict";
import { test } from "node:test";
import jwt from "jsonwebtoken";
import request from "supertest";
import { recipeBody, startTestApp } from "./helpers.js";

const { app, prisma, french, english, createUser } = await startTestApp();

const ok = async (call: PromiseLike<any>, status: number) => {
  const res = await call;
  assert.equal(res.status, status, res.text);
  return res.body;
};
const PASSWORD = "first-password";
const signUp = async (username: string, extra: object = {}) => {
  const body = { username, email: `${username}@example.com`, password: PASSWORD, languageId: french.id, ...extra };
  const { user, token } = await ok(request(app).post("/auth/register").send(body), 201);
  return { id: user.id as string, token: token as string };
};
const as = (token: string) => (method: "get" | "post" | "patch" | "delete", url: string, body?: object) => {
  const req = request(app)[method](url).set("Authorization", `Bearer ${token}`);
  return body ? req.send(body) : req;
};
const login = (email: string, password: string) => request(app).post("/auth/login").send({ email, password });

test("languages are public, and sign-up falls back to the default one", async () => {
  const { result } = await ok(request(app).get("/languages"), 200);
  assert.deepEqual(result.map((language: any) => language.code), ["fr", "en"]);
  const { token } = await signUp("default-language", { languageId: 0 });
  assert.equal((await ok(as(token)("get", "/auth"), 200)).languageId, french.id);
  await ok(request(app).post("/auth/register").send({ username: "nolang", email: "n@example.com", password: PASSWORD, languageId: 999 }), 404);
});

test("emails and usernames ignore case", async () => {
  await signUp("Emma", { email: "Emma@Example.com" });
  await ok(login("EMMA@example.com", PASSWORD), 200);
  await ok(request(app).post("/auth/register").send({ username: "emma2", email: "emma@EXAMPLE.com", password: PASSWORD }), 403);
  await ok(request(app).post("/auth/register").send({ username: "EMMA", email: "other@example.com", password: PASSWORD }), 403);
});

test("an old account whose email has capitals can still log in", async () => {
  const { id } = await signUp("legacy");
  await prisma.user.update({ where: { id }, data: { email: "Legacy@Example.com" } });
  await ok(login("legacy@example.com", PASSWORD), 200);
});

test("tokens issued before this version keep working until signed out", async () => {
  const { id } = await signUp("oldtoken");
  const oldToken = jwt.sign({ id, roles: ["USER"] }, "test-secret", { expiresIn: "60d" });
  await ok(as(oldToken)("get", "/recipes"), 200);
  await ok(as(oldToken)("post", "/auth/logout-everywhere"), 204);
  await ok(as(oldToken)("get", "/recipes"), 401);
  await ok(login("oldtoken@example.com", PASSWORD), 200);
});

test("role changes apply at once", async () => {
  const admin = await createUser("chief", french.id, ["ADMIN"]);
  await ok(admin.call("post", "/departments", { name: "Avant" }), 201);
  await prisma.user.update({ where: { id: admin.id }, data: { roles: ["USER"] } });
  await ok(admin.call("post", "/departments", { name: "Après" }), 403);
});

test("changing the password signs out the other devices", async () => {
  const { token } = await signUp("frank");
  await ok(as(token)("post", "/auth/password", { currentPassword: "nope", newPassword: "second-password" }), 403);
  const { token: newToken } = await ok(as(token)("post", "/auth/password", { currentPassword: PASSWORD, newPassword: "second-password" }), 200);
  await ok(as(token)("get", "/auth"), 401);
  await ok(as(newToken)("get", "/auth"), 200);
  await ok(login("frank@example.com", PASSWORD), 401);
  await ok(login("frank@example.com", "second-password"), 200);
});

test("the profile can be edited, with the password for the email", async () => {
  const { token } = await signUp("grace");
  const call = as(token);
  const profile = await ok(call("patch", "/auth", { username: "grace-h", languageId: english.id }), 200);
  assert.deepEqual([profile.username, profile.languageId, profile.password, profile.tokenVersion], ["grace-h", english.id, undefined, undefined]);
  await ok(call("patch", "/auth", { email: "new@example.com" }), 422);
  await ok(call("patch", "/auth", { email: "new@example.com", currentPassword: "nope" }), 403);
  await ok(call("patch", "/auth", { email: "New@example.com", currentPassword: PASSWORD }), 200);
  await ok(call("patch", "/auth", { username: "FRANK" }), 403);
  await ok(login("new@example.com", PASSWORD), 200);
});

test("deleting an account removes private data and keeps published recipes", async () => {
  const { id, token } = await signUp("henri");
  const friend = await createUser("friend");
  const call = as(token);
  const post = async (url: string, body: object) => (await ok(call("post", url, body), 201)).result;

  const inserted = await post("/recipes", recipeBody("h-inserted-draft", { isPublished: false }));
  await post("/recipes", recipeBody("h-draft", { isPublished: false }));
  await post("/recipes", recipeBody("h-public", { stage: [{ type: "recipe", recipeId: inserted.id }] }));
  await ok(friend.call("post", "/recipes", recipeBody("friend-recipe")), 201);
  await ok(call("post", "/recipes/friend-recipe/reviews", { note: 5, description: "Miam" }), 200);
  const alone = await post("/households", { name: "Seul" });
  const shared = await post("/households", { name: "Partagé" });
  await ok(call("post", `/households/${shared.id}/members`, { username: "friend" }), 201);
  await ok(call("post", `/households/${shared.id}/shopping-list`, { customLabel: "Pain" }), 201);

  await ok(call("delete", "/auth", { password: "nope" }), 403);
  await ok(call("delete", "/auth", { password: PASSWORD }), 204);

  await ok(call("get", "/auth"), 401);
  await ok(login("henri@example.com", PASSWORD), 401);
  assert.equal(await prisma.user.count({ where: { id } }), 0);
  assert.equal(await prisma.recipe.count({ where: { slug: "h-draft" } }), 0);
  const { result } = await ok(friend.call("get", "/recipes/h-public"), 200);
  assert.deepEqual([result.authorId, result.steps.length], [null, 1]);
  await ok(friend.call("get", "/recipes/h-inserted-draft"), 404);
  assert.equal((await ok(friend.call("get", "/recipes/friend-recipe"), 200)).result.reviewCount, 0);

  assert.equal(await prisma.household.count({ where: { id: alone.id } }), 0);
  const { data } = await ok(friend.call("get", "/households"), 200);
  assert.deepEqual(data[0].members.map((member: any) => [member.userId, member.role]), [[friend.id, "OWNER"]]);
  const items = (await ok(friend.call("get", `/households/${shared.id}/shopping-list`), 200)).data;
  assert.deepEqual([items[0].customLabel, items[0].addedBy], ["Pain", null]);
});

test("household invitations need the person's agreement", async () => {
  const [owner, guest, stranger] = [await createUser("owner"), await createUser("guest"), await createUser("stranger")];
  const { id } = (await ok(owner.call("post", "/households", { name: "Coloc" }), 201)).result;
  const invite = async () => (await ok(owner.call("post", `/households/${id}/invitations`, { username: "GUEST" }), 201)).result.id;

  let invitation = await invite();
  await ok(owner.call("post", `/households/${id}/invitations`, { username: "guest" }), 409);
  await ok(stranger.call("get", `/households/${id}/invitations`), 403);
  await ok(guest.call("get", `/households/${id}`), 403);
  const mine = (await ok(guest.call("get", "/households/invitations"), 200)).data;
  assert.deepEqual([mine[0].household.name, mine[0].invitedBy.username], ["Coloc", "owner"]);

  await ok(stranger.call("post", `/households/invitations/${invitation}/accept`), 404);
  await ok(stranger.call("delete", `/households/invitations/${invitation}`), 404);
  await ok(guest.call("delete", `/households/invitations/${invitation}`), 204);
  invitation = await invite();
  await ok(owner.call("delete", `/households/${id}/invitations/${invitation}`), 204);
  await ok(guest.call("post", `/households/invitations/${invitation}/accept`), 404);
  invitation = await invite();
  await ok(guest.call("post", `/households/invitations/${invitation}/accept`), 201);
  await ok(guest.call("get", `/households/${id}`), 200);
  assert.equal((await ok(guest.call("get", "/households/invitations"), 200)).data.length, 0);
});

test("ownership can be handed over, but a household always keeps an owner", async () => {
  const [owner, member] = [await createUser("owner2"), await createUser("member2")];
  const { id } = (await ok(owner.call("post", "/households", { name: "Famille" }), 201)).result;
  await ok(owner.call("post", `/households/${id}/members`, { username: "member2" }), 201);
  const setRole = (by: typeof owner, userId: string, role: string) => by.call("patch", `/households/${id}/members/${userId}`, { role });

  await ok(setRole(member, member.id, "OWNER"), 403);
  await ok(setRole(owner, owner.id, "MEMBER"), 409);
  await ok(setRole(owner, member.id, "OWNER"), 200);
  await ok(owner.call("delete", `/households/${id}/members/${owner.id}`), 204);
  await ok(member.call("get", `/households/${id}`), 200);
});

test("ticked shopping items can be cleared in one go", async () => {
  const [owner, stranger] = [await createUser("owner3"), await createUser("stranger3")];
  const { id } = (await ok(owner.call("post", "/households", { name: "Courses" }), 201)).result;
  const items = [];
  for (const customLabel of ["Pain", "Lait"]) {
    items.push((await ok(owner.call("post", `/households/${id}/shopping-list`, { customLabel }), 201)).result);
  }
  await ok(owner.call("patch", `/households/${id}/shopping-list/${items[0].id}`, { isChecked: true }), 200);
  await ok(stranger.call("delete", `/households/${id}/shopping-list/checked`), 403);
  assert.deepEqual(await ok(owner.call("delete", `/households/${id}/shopping-list/checked`), 200), { removed: 1 });
  const { data } = await ok(owner.call("get", `/households/${id}/shopping-list`), 200);
  assert.deepEqual(data.map((item: any) => item.customLabel), ["Lait"]);
  await ok(owner.call("post", `/households/${id}/shopping-list`, { ingredientId: 9999 }), 404);
});

test("a body that isn't valid JSON is the caller's mistake", async () => {
  await ok(request(app).post("/auth/login").set("Content-Type", "application/json").send("{oops"), 400);
});
