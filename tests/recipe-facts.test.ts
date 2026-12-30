import assert from "node:assert/strict";
import { test } from "node:test";
import { recipeBody, startTestApp } from "./helpers.js";

const { prisma, french, createUser } = await startTestApp();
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
const create = (slug: string, extra: object = {}, user = alice) => ok(user.call("post", "/recipes", recipeBody(slug, extra)), 201);
const read = (slug: string, user = alice) => ok(user.call("get", `/recipes/${slug}`), 200);
const slugs = async (query: string, user = alice): Promise<string[]> => {
  const res = await user.call("get", `/recipes?limit=100&${query}`);
  assert.equal(res.status, 200, res.text);
  return res.body.data.map((recipe: any) => recipe.slug).sort();
};
const prefer = (user: User, body: object) => ok(user.call("patch", "/me/preferences", body), 200);

const departmentId = await add("departments", { name: "Rayon" });
const g = await add("units", { name: "g", type: "WEIGHT", code: "g" });
const kg = await add("units", { name: "kg", type: "WEIGHT", code: "kg" });
const ml = await add("units", { name: "ml", type: "VOLUME", code: "ml" });
const piece = await add("units", { name: "pièce", type: "QUANTITY", code: "piece" });
await ok(admin.call("post", `/units/${kg}/conversions`, { targetUnitId: g, factor: 1000 }), 201);

const checked = { departmentId, allergensChecked: true, containsAlcohol: false };
const flour = await add("ingredients", {
  ...checked, name: "Farine", origin: "PLANT", allergens: ["GLUTEN"], calories: 360, protein: 10, carbs: 75, fat: 1,
  price: 1.5, priceUnitId: kg,
});
const milk = await add("ingredients", {
  ...checked, name: "Lait", origin: "ANIMAL_PRODUCT", allergens: ["MILK"], density: 1, calories: 50, protein: 3, carbs: 5, fat: 2,
});
const egg = await add("ingredients", {
  ...checked, name: "Œuf", origin: "ANIMAL_PRODUCT", allergens: ["EGGS"], averageWeight: 50, calories: 140, protein: 12, carbs: 1, fat: 10,
  price: 3, priceQuantity: 6, priceUnitId: piece,
});
const ham = await add("ingredients", { ...checked, name: "Jambon", origin: "MEAT", containsPork: true });
const tomato = await add("ingredients", { ...checked, name: "Tomate", origin: "PLANT", seasonMonths: [9, 6, 7, 8] });
const leek = await add("ingredients", { ...checked, name: "Poireau", origin: "PLANT", seasonMonths: [9, 10, 11, 12] });
const mystery = await add("ingredients", { departmentId, name: "Sauce maison" });

const line = (ingredientId: number, quantity: number, unitId = g) => ({ ingredientId, quantity, unitId });

const dough = await create("dough", { part: 2, ingredients: [line(flour, 200), line(egg, 1, piece)] });
await create("quiche", { part: 4, stage: [{ type: "recipe", recipeId: dough.id }], ingredients: [line(milk, 100, ml), line(ham, 100)] });
await create("tomato-salad", { ingredients: [line(tomato, 400)] });
await create("tomato-leek", { ingredients: [line(tomato, 400), line(leek, 200)] });
await create("with-mystery", { ingredients: [line(tomato, 100), line(mystery, 50)] });
await create("no-list");
const parent = await create("around-no-list", { ingredients: [line(tomato, 1)], stage: [{ type: "recipe", recipeId: (await read("no-list")).id }] });

test("allergens and diets include those of inserted recipes", async () => {
  const { dietary } = await read("quiche");
  assert.deepEqual(dietary, {
    allergens: ["GLUTEN", "EGGS", "MILK"], isComplete: true,
    diets: { VEGETARIAN: "NO", VEGAN: "NO", PESCATARIAN: "NO", NO_PORK: "NO", NO_ALCOHOL: "YES" },
  });
  assert.equal((await read("dough")).dietary.diets.VEGETARIAN, "YES");
});

test("what nobody has checked is unknown, never safe", async () => {
  for (const slug of ["with-mystery", "no-list", "around-no-list"]) {
    const { dietary } = await read(slug);
    assert.equal(dietary.isComplete, false, slug);
    assert.equal(dietary.diets.VEGAN, "UNKNOWN", slug);
  }
  await prefer(bob, { allergies: ["NUTS"], diets: [] });
  assert.equal((await read("with-mystery", bob)).suitability.status, "UNKNOWN");
  assert.equal((await read("tomato-salad", bob)).suitability.status, "SUITABLE");
  assert.equal((await read("tomato-salad", alice)).suitability.status, null);
  assert.ok(!(await slugs("suitableForMe=true", bob)).includes("with-mystery"));
  assert.deepEqual(await slugs("withoutAllergens=NUTS"), ["dough", "quiche", "tomato-leek", "tomato-salad"]);
});

test("a declared allergen overrides the origin, e.g. margarine with milk", async () => {
  const margarine = await add("ingredients", { ...checked, name: "Margarine", origin: "PLANT", allergens: ["MILK"] });
  await create("toast", { ingredients: [line(margarine, 10)] });
  const { diets } = (await read("toast")).dietary;
  assert.deepEqual([diets.VEGAN, diets.VEGETARIAN], ["NO", "YES"]);
});

test("nutrition and cost are worked out from the ingredients, for the right portions", async () => {
  // Half portions: 100 g of flour and half an egg (25 g) each.
  const { nutrition, estimatedCost } = await read("dough");
  assert.deepEqual(nutrition, { calories: 395, protein: 13, carbs: 75.3, fat: 3.5, isComplete: true });
  // 200 g at 1.50 a kilo, and one egg at 3.00 for six.
  assert.deepEqual(estimatedCost, { total: 0.8, perPortion: 0.4, isComplete: true });

  // The dough is doubled to serve 4; ham has no nutrition, milk and ham no price.
  const quiche = await read("quiche");
  assert.deepEqual(quiche.nutrition, { calories: 408, protein: 13.8, carbs: 76.5, fat: 4, isComplete: false });
  assert.deepEqual(quiche.estimatedCost, { total: 1.6, perPortion: 0.4, isComplete: false });
  assert.deepEqual([(await read("no-list")).nutrition, (await read("no-list")).estimatedCost], [null, null]);
});

test("seasons", async () => {
  assert.deepEqual((await read("tomato-salad")).seasonMonths, [6, 7, 8, 9]);
  assert.deepEqual((await read("tomato-leek")).seasonMonths, [9]);
  assert.equal((await read("dough")).seasonMonths, null);
  const salads = ["around-no-list", "tomato-salad", "with-mystery"];
  assert.deepEqual(await slugs("inSeason=7"), salads);
  assert.deepEqual(await slugs("inSeason=9"), [...salads, "tomato-leek"].sort());
  assert.deepEqual(await slugs("inSeason=12"), []);
});

test("unsuitable recipes are flagged, or hidden if the user prefers", async () => {
  await prefer(bob, { allergies: ["EGGS"], diets: ["VEGETARIAN"], dislikedIngredientIds: [leek, leek] });
  const { suitability } = await read("quiche", bob);
  assert.deepEqual(suitability, { status: "UNSUITABLE", allergens: ["EGGS"], diets: ["VEGETARIAN"], dislikedIngredientIds: [] });
  assert.deepEqual((await read("tomato-leek", bob)).suitability, { status: "SUITABLE", allergens: [], diets: [], dislikedIngredientIds: [leek] });
  assert.ok((await slugs("", bob)).includes("quiche"));

  await prefer(bob, { unsuitableRecipes: "HIDE" });
  await create("bob-quiche", { ingredients: [line(egg, 1, piece)] }, bob);
  await bob.call("put", "/recipes/quiche/favorite");
  const shown = await slugs("", bob);
  assert.ok(!shown.includes("quiche") && !shown.includes("dough"));
  assert.ok(shown.includes("with-mystery") && shown.includes("bob-quiche"));
  assert.ok((await slugs("suitableForMe=false", bob)).includes("quiche"));
  assert.deepEqual(await slugs("favoritedByMe=true", bob), ["quiche"]);
  assert.deepEqual(await slugs("suitableForMe=true", bob), ["toast", "tomato-salad"]);
});

test("the filters agree with what each recipe says", async () => {
  const { data } = (await alice.call("get", "/recipes?limit=100")).body;
  for (const diet of ["VEGETARIAN", "VEGAN", "PESCATARIAN", "NO_PORK", "NO_ALCOHOL"]) {
    const expected = data.filter((recipe: any) => recipe.dietary.diets[diet] === "YES").map((recipe: any) => recipe.slug).sort();
    assert.deepEqual(await slugs(`diets=${diet}`), expected, diet);
  }
  for (const allergen of ["GLUTEN", "EGGS", "MILK"]) {
    const expected = data
      .filter((recipe: any) => recipe.dietary.isComplete && !recipe.dietary.allergens.includes(allergen))
      .map((recipe: any) => recipe.slug).sort();
    assert.deepEqual(await slugs(`withoutAllergens=${allergen}`), expected, allergen);
  }
  assert.equal((await alice.call("get", "/recipes?diets=PALEO")).status, 422);
});

test("changing an ingredient changes its recipes at once", async () => {
  await ok(admin.call("patch", `/ingredients/${tomato}`, { allergens: ["SULPHITES"] }), 200);
  assert.deepEqual((await read("tomato-salad")).dietary.allergens, ["SULPHITES"]);
  await ok(admin.call("patch", `/ingredients/${tomato}`, { allergens: [] }), 200);
});

test("ingredient details are checked", async () => {
  const patch = (body: object, status: number) => ok(admin.call("patch", `/ingredients/${flour}`, body), status);
  await patch({ price: 2 }, 422);
  await patch({ priceQuantity: 2 }, 422);
  await patch({ seasonMonths: [13] }, 422);
  await patch({ allergens: ["CATS"] }, 422);
  await patch({ price: null }, 200);
  assert.deepEqual(await prisma.ingredient.findUnique({ where: { id: flour }, select: { price: true, priceQuantity: true, priceUnitId: true, calories: true } }),
    { price: null, priceQuantity: null, priceUnitId: null, calories: 360 });
  await ok(admin.call("delete", `/units/${piece}`), 409);
  const unchecked = await ok(admin.call("get", "/ingredients?unchecked=true"), 200);
  assert.deepEqual(unchecked.map((item: any) => item.id), [mystery]);
  assert.ok(parent.id);
});
