import assert from "node:assert/strict";
import { test } from "node:test";
import { recipeBody, startTestApp } from "./helpers.js";

const { prisma, french, english, createUser } = await startTestApp();
const admin = await createUser("admin", french.id, ["ADMIN"]);
const alice = await createUser("alice");
const bob = await createUser("bob");
const john = await createUser("john", english.id);

type User = typeof alice;
const ok = async (request: PromiseLike<any>, status: number) => {
  const res = await request;
  assert.equal(res.status, status, res.text);
  return res.body.result;
};
const add = async (table: string, body: object): Promise<number> => (await ok(admin.call("post", `/${table}`, body), 201)).id;
const create = (user: User, slug: string, extra: object = {}) => ok(user.call("post", "/recipes", recipeBody(slug, extra)), 201);
const read = (user: User, slug: string) => ok(user.call("get", `/recipes/${slug}`), 200);
const list = async (query: string, user = alice) => {
  const res = await user.call("get", `/recipes?limit=100&${query}`);
  assert.equal(res.status, 200, res.text);
  return res.body.data as any[];
};
const slugs = async (query: string, user = alice) => (await list(query, user)).map((recipe) => recipe.slug).sort();

const departmentId = await add("departments", { name: "Rayon" });
const categoryId = await add("categories", { name: "Catégorie" });
const unitId = await add("units", { name: "g", type: "WEIGHT" });
const butter = await add("ingredients", { name: "Beurre", departmentId });
const milk = await add("ingredients", { name: "Lait", departmentId });
const whisk = await add("ustensils", { name: "Fouet" });
const winter = await add("tags", { name: "Hiver", categoryId });
const quick = await add("tags", { name: "Rapide", categoryId });
const wineCategory = (await prisma.beverageCategory.findUniqueOrThrow({ where: { code: "wine" } })).id;
const beer = await add("beverage-categories", { name: "Bière" });
const wine = await add("beverages", { name: "Chablis", categoryId: wineCategory });
const stout = await add("beverages", { name: "Stout", categoryId: beer });
const line = (ingredientId: number, quantity: number, section?: string) => ({ ingredientId, unitId, quantity, section });

test("a recipe keeps everything it is linked to, in order, with repeated ingredients", async () => {
  await create(alice, "full", {
    ingredients: [line(milk, 1), line(butter, 100, "Pâte"), line(butter, 50, "Sauce")],
    ustensils: [{ ustensilId: whisk }, { ustensilId: whisk }],
    tags: [{ tagId: winter }],
    beverages: [{ beverageId: wine }, { beverageId: stout }, { beverageId: stout }],
  });
  const recipe = await read(bob, "full");
  assert.deepEqual(
    recipe.ingredients.map((item: any) => [item.ingredient.translations[0].name, item.quantity, item.section]),
    [["Lait", 1, null], ["Beurre", 100, "Pâte"], ["Beurre", 50, "Sauce"]]
  );
  assert.deepEqual(recipe.ustensils.map((item: any) => item.ustensil.translations[0].name), ["Fouet"]);
  assert.equal(recipe.tags[0].tag.translations[0].name, "Hiver");
  assert.deepEqual(
    recipe.beverages.map(({ beverage }: any) => [beverage.translations[0].name, beverage.category.id]),
    [["Chablis", wineCategory], ["Stout", beer]]
  );
  // The current app only reads this one.
  assert.deepEqual(recipe.wines.map((item: any) => [item.wine.id, item.wine.translations[0].name]), [[wine, "Chablis"]]);

  await ok(alice.call("patch", "/recipes/full", { ingredients: [line(butter, 2), line(milk, 3)] }), 200);
  assert.deepEqual((await read(bob, "full")).ingredients.map((item: any) => item.quantity), [2, 3]);
});

test("unknown links are named, and nothing is saved", async () => {
  await create(alice, "stable", { beverages: [{ beverageId: wine }] });
  const res = await alice.call("patch", "/recipes/stable", {
    part: 9, tags: [{ tagId: 99999 }], beverages: [{ beverageId: 66666 }], ingredients: [{ ingredientId: 88888, unitId: 77777, quantity: 1 }],
  });
  assert.equal(res.status, 404);
  assert.deepEqual(res.body.error.details.missing, { ingredients: [88888], units: [77777], tags: [99999], beverages: [66666] });
  const recipe = await read(alice, "stable");
  assert.deepEqual([recipe.part, recipe.beverages.length], [4, 1]);
});

test("optional values can be cleared", async () => {
  await create(alice, "cleared", { price: 5, difficulty: "HARD", description: "d", note: 4, cookingTime: 10 });
  const empty = { price: null, difficulty: null, description: null, note: null, cookingTime: null };
  await ok(alice.call("patch", "/recipes/cleared", empty), 200);
  const recipe = await read(alice, "cleared");
  assert.deepEqual(
    [recipe.price, recipe.difficulty, recipe.translations[0].description, recipe.note, recipe.cookingTime],
    [null, null, null, null, null]
  );
});

test("recipes appear in the reader's language first, and never without a name", async () => {
  await create(alice, "bilingual");
  assert.equal((await read(john, "bilingual")).translations[0].languageId, french.id);
  await prisma.user.update({ where: { id: admin.id }, data: { languageId: english.id } });
  await ok(admin.call("patch", "/recipes/bilingual", { description: "In English" }), 200);
  await prisma.user.update({ where: { id: admin.id }, data: { languageId: french.id } });

  const [first] = (await read(john, "bilingual")).translations;
  assert.deepEqual([first.languageId, first.name, first.description], [english.id, "bilingual", "In English"]);
  assert.equal((await read(alice, "bilingual")).translations[0].languageId, french.id);
  assert.equal((await list("search=bilingual", john))[0].translations[0].languageId, english.id);
});

test("nested recipes show their steps, ingredients and utensils", async () => {
  const cream = await create(alice, "n-cream", { part: 2, ingredients: [line(milk, 10)], ustensils: [{ ustensilId: whisk }] });
  const filling = await create(alice, "n-filling", { stage: [{ type: "recipe", recipeId: cream.id }] });
  await create(alice, "n-cake", { stage: [{ type: "recipe", recipeId: filling.id }, { type: "recipe", recipeId: cream.id }] });

  const [first, second] = (await read(bob, "n-cake")).steps;
  assert.equal(first.steps[0].recipe.slug, "n-cream");
  assert.equal(first.steps[0].ingredients[0].quantity, 20);
  assert.equal(second.ustensils[0].ustensil.translations[0].name, "Fouet");

  const loop = await alice.call("patch", "/recipes/n-cream", { stage: [{ type: "recipe", recipeId: filling.id }] });
  assert.equal(loop.body.error.code, "RECIPE_STEP_CYCLE");
});

test("filters", async () => {
  await create(alice, "f-a", { tags: [{ tagId: winter }, { tagId: quick }], difficulty: "EASY", price: 3, preparationTime: 10, ingredients: [line(butter, 1)] });
  await create(alice, "f-b", { tags: [{ tagId: quick }], difficulty: "HARD", price: 20, preparationTime: 10, cookingTime: 60, ingredients: [line(butter, 1), line(milk, 1)] });

  assert.deepEqual(await slugs(`tagIds=${quick}`), ["f-a", "f-b"]);
  assert.deepEqual(await slugs(`tagIds=${quick},${winter}`), ["f-a"]);
  assert.deepEqual(await slugs(`ingredientIds=${butter},${milk}&difficulty=HARD`), ["f-b"]);
  assert.deepEqual(await slugs("maxPrice=5"), ["f-a"]);
  assert.deepEqual(await slugs(`maxTime=30&tagIds=${quick}`), ["f-a"]);
  assert.equal((await alice.call("get", "/recipes?tagIds=abc")).status, 422);
  // Recipes without a price come last in both directions.
  for (const order of ["asc", "desc"]) {
    const prices = (await list(`sortBy=price&sortOrder=${order}`)).map((recipe) => recipe.price);
    assert.deepEqual(prices.slice(0, 2), order === "asc" ? [3, 20] : [20, 3]);
    assert.equal(prices.at(-1), null);
  }
});

test("recipes that can be cooked with what is in the kitchen", async () => {
  const { id } = await ok(alice.call("post", "/households", { name: "Cuisine" }), 201);
  await ok(alice.call("post", `/households/${id}/ingredients`, { ingredientId: butter, unitId, quantity: 1 }), 201);
  assert.deepEqual(await slugs(`availableInHousehold=${id}`), ["f-a"]);
  assert.deepEqual(await slugs(`availableInHousehold=${id}`, bob), []);
});

test("search ignores accents, case and wildcards", async () => {
  await create(alice, "s-creme", { name: "CRÈME brûlée" });
  await create(alice, "s-boeuf", { name: "Bœuf 100% maison" });
  assert.deepEqual(await slugs("search=creme%20BRULEE"), ["s-creme"]);
  assert.deepEqual(await slugs("search=cr%C3%A8me"), ["s-creme"]);
  assert.deepEqual(await slugs("search=boeuf"), ["s-boeuf"]);
  assert.deepEqual(await slugs("search=%25"), ["s-boeuf"]);
});

test("ratings come from the reviews, and admins can remove a review", async () => {
  await create(alice, "rated", { note: 5 });
  assert.deepEqual([(await read(alice, "rated")).averageRating, (await read(alice, "rated")).reviewCount], [null, 0]);
  await ok(bob.call("post", "/recipes/rated/reviews", { note: 2, description: "Bof" }), 200);
  await ok(john.call("post", "/recipes/rated/reviews", { note: 3, description: "Ok" }), 200);
  const [listed] = await list("search=rated");
  assert.deepEqual([listed.averageRating, listed.reviewCount, listed.note], [2.5, 2, 5]);

  await ok(alice.call("delete", `/recipes/rated/reviews/${bob.id}`), 403);
  await ok(admin.call("delete", `/recipes/rated/reviews/${bob.id}`), 204);
  assert.equal((await read(alice, "rated")).reviewCount, 1);
});

test("favorites can be set and unset repeatedly, and still toggled", async () => {
  await create(alice, "fav");
  for (let i = 0; i < 2; i++) assert.deepEqual((await bob.call("put", "/recipes/fav/favorite")).body, { isFavorited: true });
  assert.equal((await read(bob, "fav")).isFavorited, true);
  for (let i = 0; i < 2; i++) assert.deepEqual((await bob.call("delete", "/recipes/fav/favorite")).body, { isFavorited: false });
  assert.deepEqual((await bob.call("post", "/recipes/fav/favorite")).body, { isFavorited: true });
  assert.deepEqual((await bob.call("post", "/recipes/fav/favorite")).body, { isFavorited: false });
});

test("beverages belong to a category that can be changed, filtered on, and not deleted while used", async () => {
  const tea = await add("beverage-categories", { name: "Thé" });
  const id = await add("beverages", { name: "Stout", categoryId: tea });
  await ok(admin.call("patch", `/beverages/${id}`, { categoryId: beer }), 409);
  await ok(admin.call("patch", `/beverages/${id}`, { categoryId: 9999 }), 404);
  await ok(admin.call("patch", `/beverages/${id}`, { name: "Earl Grey" }), 200);
  const ids = async (categoryId: number) => (await ok(alice.call("get", `/beverages?categoryId=${categoryId}`), 200)).map((item: any) => item.id);
  assert.deepEqual([await ids(tea), await ids(beer)], [[id], [stout]]);
  await ok(admin.call("delete", `/beverage-categories/${tea}`), 409);
  await ok(admin.call("patch", `/beverages/${id}`, { categoryId: beer }), 200);
  assert.deepEqual([await ids(tea), await ids(beer)], [[], [id, stout]]);
  await ok(admin.call("delete", `/beverage-categories/${tea}`), 204);
  await ok(admin.call("delete", `/beverages/${stout}`), 409);
  await ok(admin.call("post", "/beverages", { name: "Sans catégorie" }), 422);
});
