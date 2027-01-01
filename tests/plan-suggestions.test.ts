import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { recipeBody, startTestApp } from "./helpers.js";

// Stands in for the AI service: it keeps what it was asked, and answers what the test says.
let asked: any;
let answer: (message: string) => { meals: { meal: number; recipe: number | null }[] };
let finishReason = "stop";
let status = 200;
const ai = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  asked = JSON.parse(body);
  const text = JSON.stringify(answer(asked.messages[1].content));
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify({
    choices: [{ index: 0, finish_reason: finishReason, message: { role: "assistant", content: text } }],
  }));
});
await new Promise<void>((resolve) => ai.listen(0, "127.0.0.1", resolve));
after(() => ai.close());
process.env.AI_API_URL = `http://127.0.0.1:${(ai.address() as AddressInfo).port}`;

const { french, createUser } = await startTestApp();
const admin = await createUser("admin", french.id, ["ADMIN"]);
const alice = await createUser("alice");
const bob = await createUser("bob");

const ok = async (request: PromiseLike<any>, status = 200) => {
  const res = await request;
  assert.equal(res.status, status, res.text);
  return res.body.result ?? res.body;
};
const add = async (table: string, body: object): Promise<number> => (await ok(admin.call("post", `/${table}`, body), 201)).id;
const publish = async (slug: string, extra: object = {}, user = alice): Promise<number> => (await ok(user.call("post", "/recipes", recipeBody(slug, extra)), 201)).id;

const produce = await add("departments", { name: "Légumes" });
const g = await add("units", { name: "g", type: "WEIGHT", code: "g" });
const checked = { allergensChecked: true, containsAlcohol: false, departmentId: produce };
const leek = await add("ingredients", { ...checked, name: "Poireau", origin: "PLANT", seasonMonths: [1, 2] });
const carrot = await add("ingredients", { ...checked, name: "Carotte", origin: "PLANT" });
const chicken = await add("ingredients", { ...checked, name: "Poulet", origin: "MEAT" });
const oven = await add("ustensils", { name: "Four" });
const pot = await add("ustensils", { name: "Casserole" });
const made = (ingredientId: number, ustensilId?: number) => ({
  ingredients: [{ ingredientId, unitId: g, quantity: 100 }],
  ustensils: ustensilId ? [{ ustensilId }] : [],
});

const gratin = await publish("gratin", made(leek, oven));
const soup = await publish("soupe", made(carrot, pot));
const roast = await publish("poulet-roti", made(chicken));
// Not a meal on its own: never suggested.
const sauce = await publish("sauce", { ...made(carrot), isCompleteMeal: false });
await publish("brouillon", { ...made(carrot), isPublished: false }, bob);

const [lunch, dinner] = (await ok(alice.call("get", "/meal-types"))).map((type: any) => type.id);
const newHome = async (name: string) => (await ok(alice.call("post", "/households", { name }), 201)).id as string;
const suggest = (home: string, body: object, user = alice, status = 200) => ok(user.call("post", `/households/${home}/meals/suggestions`, body), status);
const listed = () => [...asked.messages[1].content.matchAll(/^(\d+)\. .* \[/gm)].map((match: any) => Number(match[1]));

test("without a key, the app is told so", async () => {
  delete process.env.AI_API_KEY;
  const home = await newHome("Sans clé");
  const body = await suggest(home, { dates: ["2027-01-04"] }, alice, 503);
  assert.equal(body.error.code, "AI_NOT_CONFIGURED");
  process.env.AI_API_KEY = "test-key";
});

test("suggests recipes for the empty meals of any days, without saving them", async () => {
  const home = await newHome("Maison");
  await ok(alice.call("put", `/households/${home}/typical-week`, {
    meals: [
      { weekday: 1, mealTypeId: lunch, atHome: 0 }, { weekday: 1, mealTypeId: dinner, atHome: 4 },
      { weekday: 3, mealTypeId: lunch, atHome: 1, toGo: 1 }, { weekday: 3, mealTypeId: dinner, atHome: 4 },
    ],
  }));
  await ok(alice.call("post", `/households/${home}/planned-meals`, { date: "2027-01-06", mealTypeId: dinner, note: "Restes" }), 201);
  await ok(alice.call("post", `/households/${home}/ingredients`, { ingredientId: carrot, unitId: g, quantity: 500 }), 201);

  answer = () => ({ meals: [{ meal: 1, recipe: soup }, { meal: 2, recipe: soup }, { meal: 9, recipe: soup }] });
  const { meals, recipeCount } = await suggest(home, { dates: ["2027-01-06", "2027-01-04"], prompt: "Du fromage", wishes: ["BATCH_COOKING"] });
  assert.equal(recipeCount, 3);
  assert.deepEqual(meals.map((meal: any) => [meal.date, meal.mealTypeId, meal.recipe?.slug, meal.reason, meal.cookedOn]), [
    ["2027-01-04", dinner, "soupe", "USES_STOCK", null],
    ["2027-01-06", lunch, "soupe", "ALREADY_COOKED", "2027-01-04"],
  ]);
  assert.match(asked.messages[1].content, /Du fromage/);
  assert.match(asked.messages[1].content, /Batch cooking/);
  assert.match(asked.messages[1].content, /1 at home, 1 to take away/);
  const plan = await ok(alice.call("get", `/households/${home}/meals?from=2027-01-04&to=2027-01-06`));
  assert.equal(plan.days.flatMap((day: any) => day.meals.flatMap((meal: any) => meal.dishes)).length, 1);
});

test("only offers recipes that suit the members and the utensils", async () => {
  const home = await newHome("Régime");
  answer = () => ({ meals: [{ meal: 1, recipe: roast }] });
  await suggest(home, { dates: ["2027-01-04"] });
  assert.deepEqual(listed(), [gratin, soup, roast]);

  await ok(alice.call("post", `/households/${home}/ustensils`, { ustensilId: pot }), 201);
  await suggest(home, { dates: ["2027-01-04"] });
  assert.deepEqual(listed(), [soup, roast]);
  const makeable = await ok(alice.call("get", `/recipes?makeableInHousehold=${home}`));
  assert.deepEqual(makeable.data.map((recipe: any) => recipe.id).sort(), [soup, roast, sauce].sort());
  assert.equal((await ok(bob.call("get", `/recipes?makeableInHousehold=${home}`))).data.length, 0);

  await ok(alice.call("patch", "/me/preferences", { diets: ["VEGETARIAN"] }));
  const { meals } = await suggest(home, { dates: ["2027-01-04"] });
  assert.deepEqual(listed(), [soup]);
  // The AI chose a recipe that wasn't offered: dropped.
  assert.equal(meals[0].recipe, null);
  await ok(alice.call("patch", "/me/preferences", { diets: [] }));
});

test("adjusts earlier suggestions", async () => {
  const home = await newHome("Ajustée");
  answer = () => ({ meals: [{ meal: 1, recipe: gratin }, { meal: 2, recipe: roast }] });
  const { meals } = await suggest(home, {
    dates: ["2027-01-04"],
    current: [{ date: "2027-01-04", mealTypeId: lunch, recipeSlug: "soupe" }, { date: "2027-01-04", mealTypeId: dinner, recipeSlug: "poulet-roti" }],
    change: "Moins de soupe",
  });
  assert.match(asked.messages[1].content, new RegExp(`1: ${soup}\n2: ${roast}`));
  assert.match(asked.messages[1].content, /Moins de soupe/);
  assert.equal(meals[0].reason, "IN_SEASON");
});

test("refuses strangers and unusable answers", async () => {
  const home = await newHome("Privée");
  await suggest(home, { dates: ["2027-01-04"] }, bob, 403);
  await suggest(home, { dates: ["2027-01-04", "2027-06-04"] }, alice, 422);
  await suggest(home, { dates: [] }, alice, 422);
  finishReason = "length";
  assert.equal((await suggest(home, { dates: ["2027-01-04"] }, alice, 502)).error.code, "AI_FAILED");
  finishReason = "stop";
  status = 429;
  const busy = await alice.call("post", `/households/${home}/meals/suggestions`, { dates: ["2027-01-04"] });
  assert.equal(busy.body.error.code, "AI_BUSY");
  status = 200;
});

test("asks in the shape strict answers need", () => {
  const { schema, strict } = asked.response_format.json_schema;
  assert.equal(strict, true);
  assert.deepEqual(schema.required, ["meals"]);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.meals.items, {
    type: "object",
    properties: { meal: { type: "integer" }, recipe: { anyOf: [{ type: "integer" }, { type: "null" }] } },
    required: ["meal", "recipe"],
    additionalProperties: false,
  });
});
