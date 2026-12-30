import assert from "node:assert/strict";
import { test } from "node:test";
import { recipeBody, startTestApp } from "./helpers.js";

const { prisma, french, english, createUser } = await startTestApp();
const admin = await createUser("admin", french.id, ["ADMIN"]);
const alice = await createUser("alice");
const bob = await createUser("bob");

type User = typeof alice;
const ok = async (request: PromiseLike<any>, status: number) => {
  const res = await request;
  assert.equal(res.status, status, res.text);
  return res.body.result;
};
const add = async (table: string, body: object): Promise<number> => (await ok(admin.call("post", `/${table}`, body), 201)).id;
const create = (user: User, slug: string, extra: object = {}) => ok(user.call("post", "/recipes", recipeBody(slug, extra)), 201);
const read = (user: User, slug: string) => ok(user.call("get", `/recipes/${slug}`), 200);
const edit = (slug: string, body: object, status = 200) => ok(alice.call("patch", `/recipes/${slug}`, body), status);

const departmentId = await add("departments", { name: "Rayon" });
const unitId = await add("units", { name: "g", type: "WEIGHT" });
const butter = await add("ingredients", { name: "Beurre", departmentId });
const oil = await add("ingredients", { name: "Huile", departmentId });
const onion = await add("ingredients", { name: "Oignon", departmentId });
const salt = await add("ingredients", { name: "Sel", departmentId });
const line = (ingredientId: number, extra: object = {}) => ({ ingredientId, unitId, quantity: 10, ...extra });

// Each step with the ingredients it uses, by id.
const usedIn = (recipe: any) =>
  recipe.steps.map((step: any) =>
    step.ingredientLineIds.map((id: number) => recipe.ingredients.find((item: any) => item.id === id).ingredientId)
  );

const full = {
  sourceName: "Mamie", sourceUrl: "https://example.com/recette",
  ingredients: [
    line(onion, { note: "émincé" }),
    line(butter, { substitutes: [{ ingredientId: oil, quantity: 8, unitId }] }),
    line(salt, { isOptional: true }),
  ],
  stage: [
    { type: "text", text: "Fondre", timerSeconds: 300, image: "https://example.com/a.jpg", ingredientLines: [0, 1] },
    { type: "text", text: "Saler", ingredientLines: [2, 2] },
  ],
};

test("steps have a timer, a photo and ingredients; lines a note and substitutes", async () => {
  await create(alice, "full", full);
  const recipe = await read(bob, "full");
  assert.deepEqual([recipe.steps[0].timerSeconds, recipe.steps[0].image], [300, "https://example.com/a.jpg"]);
  assert.deepEqual(usedIn(recipe), [[onion, butter], [salt]]);
  assert.deepEqual(recipe.ingredients.map((item: any) => [item.note, item.isOptional]), [["émincé", false], [null, false], [null, true]]);
  const [substitute] = recipe.ingredients[1].substitutes;
  assert.deepEqual([substitute.ingredient.translations[0].name, substitute.quantity, substitute.unit.translations[0].name], ["Huile", 8, "g"]);
  assert.deepEqual([recipe.sourceName, recipe.sourceUrl, recipe.author.username], ["Mamie", "https://example.com/recette", "alice"]);
  assert.equal(recipe.author.email, undefined);
});

test("editing keeps the new details when the request doesn't mention them", async () => {
  await create(alice, "kept", full);
  // An app that only knows the old fields sends the steps back, reordered.
  await edit("kept", { stage: [{ type: "text", text: "Saler" }, { type: "text", text: "Fondre" }] });
  let recipe = await read(alice, "kept");
  assert.deepEqual(usedIn(recipe), [[salt], [onion, butter]]);
  assert.equal(recipe.steps[1].timerSeconds, 300);

  // Same with the ingredients: reordered, one removed.
  await edit("kept", { ingredients: [line(butter), line(onion, { quantity: 99 })] });
  recipe = await read(alice, "kept");
  assert.deepEqual(usedIn(recipe), [[], [butter, onion]]);
  assert.deepEqual(recipe.ingredients.map((item: any) => [item.quantity, item.note, item.substitutes.length]), [[10, null, 1], [99, "émincé", 0]]);

  // Both at once, then explicit removal.
  await edit("kept", { stage: [{ type: "text", text: "Fondre" }], ingredients: [line(onion), line(butter)] });
  assert.deepEqual(usedIn(await read(alice, "kept")), [[onion, butter]]);
  await edit("kept", {
    stage: [{ type: "text", text: "Fondre", timerSeconds: null, image: null, ingredientLines: [] }],
    ingredients: [line(onion, { note: null }), line(butter, { substitutes: [] })],
    sourceName: null,
  });
  recipe = await read(alice, "kept");
  assert.deepEqual([usedIn(recipe), recipe.steps[0].timerSeconds, recipe.steps[0].image, recipe.sourceName], [[[]], null, null, null]);
  assert.deepEqual(recipe.ingredients.map((item: any) => [item.note, item.substitutes.length]), [[null, 0], [null, 0]]);

  await edit("kept", { part: 7 });
  assert.equal((await read(alice, "kept")).ingredients.length, 2);
});

test("a line can be followed by its id when the ingredient changes", async () => {
  await create(alice, "by-id", full);
  const before = await read(alice, "by-id");
  await edit("by-id", { ingredients: [line(oil, { id: before.ingredients[1].id }), line(onion)] });
  assert.deepEqual(usedIn(await read(alice, "by-id")), [[oil, onion], []]);
  await edit("by-id", { ingredients: [line(oil, { id: before.ingredients[1].id })] }, 422);
});

test("wrong details are refused, and nothing is saved", async () => {
  await create(alice, "strict", full);
  await edit("strict", { part: 9, stage: [{ type: "text", text: "x", ingredientLines: [3] }] }, 422);
  await edit("strict", { part: 9, ingredients: [line(onion, { substitutes: [{ ingredientId: 9999 }] })] }, 404);
  await edit("strict", { ingredients: [line(onion, { substitutes: [{ ingredientId: oil, quantity: 3 }] })] }, 422);
  await edit("strict", { sourceUrl: "javascript:alert(1)" }, 422);
  assert.equal((await read(alice, "strict")).part, 4);
  await ok(admin.call("delete", `/ingredients/${oil}`), 409);
});

test("anyone can make their own version of a recipe", async () => {
  const base = await create(alice, "base");
  await create(alice, "original", { ...full, price: 5, note: 4, stage: [...full.stage, { type: "recipe", recipeId: base.id }] });
  const recipeId = (await prisma.recipe.findUniqueOrThrow({ where: { slug: "original" } })).id;
  await prisma.recipeTranslation.create({ data: { recipeId, languageId: english.id, name: "Original" } });

  const copy = await ok(bob.call("post", "/recipes/original/copy", { name: "Ma version" }), 201);
  assert.equal(copy.slug, "original-copy");
  const mine = await read(bob, "original-copy");
  assert.deepEqual([mine.isPublished, mine.authorId, mine.price, mine.note, mine.copiedFrom.slug], [false, bob.id, 5, null, "original"]);
  assert.deepEqual(mine.translations.map((item: any) => item.name), ["Ma version", "Original"]);
  assert.deepEqual(mine.ingredients.map((item: any) => [item.ingredientId, item.note, item.substitutes.length]), [[onion, "émincé", 0], [butter, null, 1], [salt, null, 0]]);
  assert.deepEqual(usedIn({ ...mine, steps: mine.steps.slice(0, 2) }), [[onion, butter], [salt]]);
  assert.equal(mine.steps[2].recipe.slug, "base");
  await ok(alice.call("get", "/recipes/original-copy"), 404);

  assert.equal((await ok(bob.call("post", "/recipes/original/copy"), 201)).slug, "original-copy-2");
  await ok(bob.call("post", "/recipes/original/copy", { slug: "base" }), 409);
  await edit("original", { isPublished: false });
  assert.equal((await read(bob, "original-copy")).copiedFrom, null);
  await ok(bob.call("post", "/recipes/original/copy"), 404);
  await ok(alice.call("delete", "/recipes/original"), 204);
  assert.equal((await read(bob, "original-copy")).copiedFrom, null);
});

test("a recipe that includes someone's private recipe can't be copied", async () => {
  const secret = await create(alice, "secret", { isPublished: false });
  await create(alice, "shows-secret", { stage: [{ type: "recipe", recipeId: secret.id }] });
  assert.equal((await bob.call("post", "/recipes/shows-secret/copy")).body.error.code, "RECIPE_NOT_COPYABLE");
  await ok(alice.call("post", "/recipes/shows-secret/copy"), 201);
});
