import assert from "node:assert/strict";
import { test } from "node:test";
import { recipeBody, startTestApp } from "./helpers.js";

const { prisma, french, createUser } = await startTestApp();
const admin = await createUser("admin", french.id, ["ADMIN"]);
const alice = await createUser("alice");
const bob = await createUser("bob");
const stranger = await createUser("stranger");

type User = typeof alice;
const ok = async (request: PromiseLike<any>, status = 200) => {
  const res = await request;
  assert.equal(res.status, status, res.text);
  return res.body.result ?? res.body;
};
const add = async (table: string, body: object): Promise<number> => (await ok(admin.call("post", `/${table}`, body), 201)).id;

const produce = await add("departments", { name: "Légumes" });
const fresh = await add("departments", { name: "Frais" });
const g = await add("units", { name: "g", type: "WEIGHT", code: "g" });
const kg = await add("units", { name: "kg", type: "WEIGHT", code: "kg" });
const ml = await add("units", { name: "ml", type: "VOLUME", code: "ml" });
const l = await add("units", { name: "l", type: "VOLUME", code: "l" });
const pinch = await add("units", { name: "pincée", type: "QUANTITY" });
await ok(admin.call("post", `/units/${kg}/conversions`, { targetUnitId: g, factor: 1000 }), 201);
await ok(admin.call("post", `/units/${l}/conversions`, { targetUnitId: ml, factor: 1000 }), 201);
const checked = { allergensChecked: true, containsAlcohol: false };
const milk = await add("ingredients", { ...checked, name: "Lait", departmentId: fresh, origin: "ANIMAL_PRODUCT", allergens: ["MILK"] });
const flour = await add("ingredients", { ...checked, name: "Farine", departmentId: produce, origin: "PLANT", allergens: ["GLUTEN"] });
const salt = await add("ingredients", { ...checked, name: "Sel", departmentId: produce, origin: "PLANT" });
const line = (ingredientId: number, quantity: number, unitId: number) => ({ ingredientId, quantity, unitId });

const publish = (slug: string, extra: object, user = alice) => ok(user.call("post", "/recipes", recipeBody(slug, extra)), 201);
const sauce = await publish("bechamel", { part: 2, ingredients: [line(milk, 250, ml), line(flour, 25, g)] });
await publish("lasagne", { part: 4, stage: [{ type: "recipe", recipeId: sauce.id }], ingredients: [line(flour, 200, g), line(salt, 1, pinch)] });
await publish("crepes", { part: 2, ingredients: [line(milk, 0.5, l), line(flour, 0.25, kg), line(salt, 2, g)], isPortable: true });
await publish("mystere", {});

const mealTypes = await ok(alice.call("get", "/meal-types"));
const [lunch, dinner] = mealTypes.map((type: any) => type.id);
const createHousehold = async (owner: User, name: string) => (await ok(owner.call("post", "/households", { name }), 201)).id as string;
const plan = (user: User, home: string, slug: string, date: string, extra: object = {}, status = 201) =>
  ok(user.call("post", `/households/${home}/planned-meals`, { recipeSlug: slug, date, mealTypeId: dinner, ...extra }), status);
const week = (user: User, home: string, from: string, to = from) => ok(user.call("get", `/households/${home}/meals?from=${from}&to=${to}`));
const shop = (home: string, from: string, to: string, user = alice) => ok(user.call("post", `/households/${home}/shopping-list/from-plan`, { from, to }));
const list = async (home: string) =>
  (await ok(alice.call("get", `/households/${home}/shopping-list`))).data.map((item: any) => [item.customLabel ?? item.ingredientId, item.quantity, item.unitId, item.isChecked]);
// Monday 4 January 2027 and the days after.
const day = (offset: number) => new Date(Date.UTC(2027, 0, 4 + offset)).toISOString().slice(0, 10);

test("lunch and dinner come first, and other meals can be added", async () => {
  assert.deepEqual(mealTypes.map((type: any) => type.code), ["lunch", "dinner"]);
  const snack = await add("meal-types", { name: "Goûter", position: 30 });
  const home = await createHousehold(alice, "Goûter");
  assert.deepEqual((await week(alice, home, day(0))).days[0].meals.map((meal: any) => meal.mealTypeId), [lunch, snack, dinner]);
  await ok(admin.call("delete", `/meal-types/${snack}`), 204);
  await plan(alice, home, "crepes", day(0));
  await ok(admin.call("delete", `/meal-types/${dinner}`), 409);
});

test("a typical week: 4 for every dinner, 2 for lunch, and food to take to work", async () => {
  const home = await createHousehold(alice, "Semaine type");
  const url = `/households/${home}/typical-week`;
  assert.deepEqual(await ok(alice.call("get", url)), { isFilled: false, meals: [] });
  assert.deepEqual((await week(alice, home, day(0))).days[0].meals[0], { mealTypeId: lunch, atHome: null, toGo: null, isNeeded: null, isChanged: false, dishes: [] });
  assert.equal((await plan(alice, home, "lasagne", day(0))).portions, 4);
  await ok(alice.call("patch", "/me/preferences", { defaultPortions: 3 }));
  assert.equal((await plan(alice, home, "lasagne", day(0))).portions, 3);

  const meals = [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => [
    { weekday, mealTypeId: lunch, atHome: 1, toGo: weekday === 2 ? 1 : 0 },
    { weekday, mealTypeId: dinner, atHome: weekday === 5 ? 0 : 4 },
  ]);
  assert.equal((await ok(alice.call("put", url, { meals }))).meals.length, 14);
  await ok(alice.call("put", url, { meals: [meals[0], meals[0]] }), 422);
  await ok(alice.call("put", url, { meals: [{ weekday: 8, mealTypeId: lunch, atHome: 1 }] }), 422);
  await ok(alice.call("put", url, { meals: [{ weekday: 1, mealTypeId: 9999, atHome: 1 }] }), 404);

  const { days } = await week(alice, home, day(0), day(6));
  assert.deepEqual(days.map((item: any) => item.weekday), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual([days[1].meals[0].atHome, days[1].meals[0].toGo], [1, 1]);
  assert.equal(days[4].meals[1].isNeeded, false);
  assert.equal((await plan(alice, home, "crepes", day(1))).portions, 4);
  assert.equal((await plan(alice, home, "crepes", day(1), { mealTypeId: lunch })).portions, 2);
  assert.equal((await plan(alice, home, "crepes", day(1), { portions: 9 })).portions, 9);

  // Guests on one date: that week changes, not the typical one.
  const guests = `/households/${home}/meals/${day(1)}/${dinner}`;
  await ok(alice.call("put", guests, { atHome: 6, updatePortions: true }));
  const tuesday = (await week(alice, home, day(1))).days[0].meals[1];
  assert.deepEqual([tuesday.atHome, tuesday.isChanged, tuesday.dishes.map((dish: any) => dish.portions)], [6, true, [6, 6]]);
  assert.equal((await week(alice, home, day(8))).days[0].meals[1].atHome, 4);
  await ok(alice.call("delete", guests), 204);
  assert.equal((await week(alice, home, day(1))).days[0].meals[1].atHome, 4);
});

test("dishes can be notes, moved, changed and removed, by members only", async () => {
  const home = await createHousehold(alice, "Plan");
  const url = `/households/${home}/planned-meals`;
  const note = await ok(alice.call("post", url, { note: "Restaurant", date: day(0), mealTypeId: dinner }), 201);
  assert.deepEqual([note.recipe, note.portions, note.date], [null, null, day(0)]);
  await ok(alice.call("post", url, { date: day(0), mealTypeId: dinner }), 422);
  await ok(alice.call("post", url, { note: "x", date: "2027-02-30", mealTypeId: dinner }), 422);
  await ok(alice.call("post", url, { note: "x", date: day(0), mealTypeId: 9999 }), 404);
  await plan(alice, home, "unknown", day(0), {}, 404);

  const moved = await ok(alice.call("patch", `${url}/${note.id}`, { date: day(3), mealTypeId: lunch }));
  assert.deepEqual([moved.date, moved.mealTypeId, moved.note], [day(3), lunch, "Restaurant"]);
  await ok(alice.call("patch", `${url}/${note.id}`, { note: null }), 422);
  const changed = await ok(alice.call("patch", `${url}/${note.id}`, { note: null, recipeSlug: "crepes" }));
  assert.deepEqual([changed.recipeName, changed.recipe.slug, changed.note], ["crepes", "crepes", null]);

  const elsewhere = await createHousehold(stranger, "Ailleurs");
  for (const call of [
    stranger.call("get", `/households/${home}/meals?from=${day(0)}&to=${day(1)}`),
    stranger.call("get", `/households/${home}/typical-week`),
    stranger.call("put", `/households/${home}/typical-week`, { meals: [] }),
    stranger.call("post", url, { note: "x", date: day(0), mealTypeId: dinner }),
    stranger.call("delete", `${url}/${note.id}`),
    stranger.call("post", `${url}/${note.id}/cooked`),
    stranger.call("post", `/households/${home}/shopping-list/from-plan`, { from: day(0), to: day(1) }),
  ]) await ok(call, 403);
  await ok(stranger.call("delete", `/households/${elsewhere}/planned-meals/${note.id}`), 404);
  await ok(alice.call("get", `/households/${home}/meals?from=${day(1)}&to=${day(0)}`), 422);
  await ok(alice.call("get", `/households/${home}/meals?from=${day(0)}&to=${day(62)}`), 422);
  await ok(alice.call("delete", `${url}/${note.id}`), 204);
});

test("a whole week can be copied", async () => {
  const home = await createHousehold(alice, "Copie");
  await plan(alice, home, "crepes", day(0), { portions: 5 });
  const cooked = await plan(alice, home, "lasagne", day(6));
  await ok(alice.call("post", `/households/${home}/planned-meals/${cooked.id}/cooked`));
  await plan(alice, home, "lasagne", day(7));
  await ok(alice.call("put", `/households/${home}/meals/${day(0)}/${dinner}`, { atHome: 5 }));
  const copy = (body: object, status: number) => ok(alice.call("post", `/households/${home}/planned-meals/copy`, { from: day(0), to: day(7), ...body }), status);
  await copy({}, 409);
  await copy({ to: day(0) }, 422);
  assert.deepEqual(await copy({ replace: true }, 201), { copied: 2 });
  const { days } = await week(alice, home, day(7), day(13));
  assert.deepEqual(days.flatMap((item: any) => item.meals.flatMap((meal: any) => meal.dishes.map((dish: any) => [item.date, dish.recipeName, dish.portions, dish.cookedAt]))),
    [[day(7), "crepes", 5, null], [day(13), "lasagne", 3, null]]);
  assert.deepEqual([days[0].meals[1].atHome, days[0].meals[1].isChanged], [5, true]);
});

test("the shopping list has enough for a whole recipe when it can't be divided", async () => {
  await publish("tarte", { part: 6, isDivisible: false, ingredients: [line(flour, 300, g)] });
  const home = await createHousehold(alice, "Tarte");
  await plan(alice, home, "tarte", day(0), { portions: 2 });
  await plan(alice, home, "tarte", day(1), { portions: 7 });
  await shop(home, day(0), day(0));
  assert.deepEqual(await list(home), [[flour, 300, g, false]]);
  await shop(home, day(1), day(1));
  assert.deepEqual(await list(home), [[flour, 600, g, false]]);
});

test("the shopping list adds up the plan and takes off what is at home", async () => {
  const home = await createHousehold(alice, "Courses");
  await plan(alice, home, "lasagne", day(0), { portions: 4 });
  const pancakes = await plan(alice, home, "crepes", day(2), { portions: 4 });
  await plan(alice, home, "mystere", day(2));
  await plan(alice, home, "crepes", day(9), { portions: 100 });
  await ok(alice.call("post", `/households/${home}/ingredients`, { ingredientId: milk, unitId: l, quantity: 1 }), 201);
  await ok(alice.call("post", `/households/${home}/ingredients`, { ingredientId: salt, unitId: l, quantity: 1 }), 201);
  await ok(alice.call("post", `/households/${home}/shopping-list`, { ingredientId: flour, unitId: g, quantity: 7 }), 201);

  // Milk: 500 + 1000 ml, less the litre at home. Flour: 50 + 200 + 500 g.
  const summary = await shop(home, day(0), day(6));
  assert.deepEqual(summary, { from: day(0), to: day(6), added: 4, notComparedIngredientIds: [salt], recipesWithoutIngredients: ["mystere"] });
  const byHand = [flour, 7, g, false];
  assert.deepEqual(await list(home), [[flour, 750, g, false], [salt, 1, pinch, false], [salt, 4, g, false], [milk, 500, ml, false], byHand]);

  // Pressing again changes nothing; a default unit is used when there is one.
  await ok(admin.call("post", `/ingredients/${flour}/units`, { unitId: kg, isDefault: true }), 201);
  await shop(home, day(0), day(6));
  assert.deepEqual((await list(home))[0], [flour, 0.75, kg, false]);
  assert.equal((await list(home)).length, 5);

  // Milk is ticked, then more is needed: only the difference is added.
  const items = (await ok(alice.call("get", `/households/${home}/shopping-list`))).data;
  assert.equal(items[0].ingredient.department.translations[0].name, "Légumes");
  const milkItem = items.find((item: any) => item.ingredientId === milk);
  await ok(alice.call("patch", `/households/${home}/shopping-list/${milkItem.id}`, { isChecked: true }));
  await ok(alice.call("patch", `/households/${home}/planned-meals/${pancakes.id}`, { portions: 6 }));
  await shop(home, day(0), day(6));
  assert.deepEqual((await list(home)).filter(([item]: any) => item === milk), [[milk, 500, ml, false], [milk, 500, ml, true]]);

  // What was ticked for this week doesn't count for another one.
  await shop(home, day(9), day(9));
  assert.deepEqual((await list(home)).filter(([item]: any) => item === milk), [[milk, 24, l, false], [milk, 500, ml, true]]);
  assert.deepEqual((await list(home)).at(-1), byHand);
});

test("two members pressing the button together don't double the list", async () => {
  const home = await createHousehold(alice, "Ensemble");
  await ok(alice.call("post", `/households/${home}/members`, { username: "bob" }), 201);
  await plan(alice, home, "crepes", day(0));
  await Promise.all([shop(home, day(0), day(0)), shop(home, day(0), day(0), bob)]);
  assert.equal((await list(home)).length, 3);
});

test("cooking a dish fills the history, and the stock only if confirmed", async () => {
  const home = await createHousehold(alice, "Cuisine");
  const stock = async () => (await ok(alice.call("get", `/households/${home}/ingredients`))).data.map((item: any) => [item.ingredientId, item.quantity]).sort();
  await ok(alice.call("post", `/households/${home}/ingredients`, { ingredientId: milk, unitId: l, quantity: 2 }), 201);
  await ok(alice.call("post", `/households/${home}/ingredients`, { ingredientId: flour, unitId: g, quantity: 100 }), 201);
  const url = `/households/${home}/planned-meals`;
  const first = await plan(alice, home, "crepes", "2026-12-01", { portions: 4 });
  const second = await plan(alice, home, "crepes", "2026-12-02", { portions: 4 });
  const note = await ok(alice.call("post", url, { note: "Restes", date: day(0), mealTypeId: dinner }), 201);

  const suggested = await ok(alice.call("get", `${url}/${first.id}/stock-use`));
  assert.deepEqual(suggested.map((item: any) => [item.ingredientId, item.quantity, item.unitId, item.inStock]), [[milk, 1, l, 2], [flour, 100, g, 100]]);
  await ok(alice.call("post", `${url}/${first.id}/cooked`, { note: "Top" }));
  assert.deepEqual(await stock(), [[milk, 2], [flour, 100]].sort());
  await ok(alice.call("post", `${url}/${first.id}/cooked`), 409);
  await ok(alice.call("post", `${url}/${note.id}/cooked`), 422);

  // A refused quantity leaves everything as it was.
  await ok(alice.call("post", `${url}/${second.id}/cooked`, { stockUse: [{ ingredientId: milk, unitId: ml, quantity: 5 }, { ingredientId: salt, unitId: g, quantity: 1 }] }), 404);
  assert.deepEqual(await stock(), [[milk, 2], [flour, 100]].sort());
  await ok(alice.call("post", `${url}/${second.id}/cooked`, { stockUse: [{ ingredientId: milk, unitId: ml, quantity: 1500 }, { ingredientId: flour, unitId: kg, quantity: 3 }] }));
  assert.deepEqual(await stock(), [[milk, 0.5]]);

  const history = async () => (await ok(alice.call("get", "/me/cooked"))).filter((entry: any) => entry.cookedAt.startsWith("2026-12-0"));
  assert.deepEqual((await history()).map((entry: any) => [entry.cookedAt.slice(0, 10), entry.portions, entry.note]), [["2026-12-02", 4, null], ["2026-12-01", 4, "Top"]]);
  await ok(alice.call("delete", `${url}/${first.id}/cooked`), 204);
  assert.equal((await history()).length, 1);
  await ok(alice.call("delete", `${url}/${second.id}`), 204);
  assert.equal((await history()).length, 1);
});

test("warnings name who a recipe doesn't suit, once they agreed to share it", async () => {
  const home = await createHousehold(alice, "Allergies");
  await ok(alice.call("post", `/households/${home}/members`, { username: "bob" }), 201);
  await ok(bob.call("patch", "/me/preferences", { allergies: ["MILK"] }));
  await plan(alice, home, "crepes", day(0));
  const seenBy = async (user: User) => {
    const { days, membersNotSharingDiet } = await week(user, home, day(0));
    return [days[0].meals[1].dishes[0].warnings, membersNotSharingDiet.map((member: any) => member.username)];
  };
  const warning = { user: { id: bob.id, username: "bob" }, status: "UNSUITABLE", allergens: ["MILK"], diets: [], dislikedIngredientIds: [] };
  assert.deepEqual(await seenBy(alice), [[], ["bob"]]);
  assert.deepEqual(await seenBy(bob), [[warning], []]);
  await ok(bob.call("patch", `/households/${home}/sharing`, { sharesDiet: true }));
  assert.deepEqual(await seenBy(alice), [[warning], []]);

  const other = await createHousehold(alice, "Invitation");
  const invitation = await ok(alice.call("post", `/households/${other}/invitations`, { username: "bob" }), 201);
  await ok(bob.call("post", `/households/invitations/${invitation.id}/accept`), 201);
  await plan(alice, other, "crepes", day(0));
  assert.deepEqual((await week(alice, other, day(0))).membersNotSharingDiet, []);
});

test("other members only see the name of a planned draft, and deleted recipes keep theirs", async () => {
  const home = await createHousehold(alice, "Brouillon");
  await ok(alice.call("post", `/households/${home}/members`, { username: "bob" }), 201);
  await publish("secret", { isPublished: false });
  await plan(alice, home, "secret", day(0));
  await plan(bob, home, "secret", day(0), {}, 404);
  const dish = async (user: User) => (await week(user, home, day(0))).days[0].meals[1].dishes[0];
  assert.equal((await dish(alice)).recipe.slug, "secret");
  assert.deepEqual([(await dish(bob)).recipe, (await dish(bob)).recipeName], [null, "secret"]);
  await ok(alice.call("delete", "/recipes/secret"), 204);
  assert.deepEqual([(await dish(alice)).recipe, (await dish(alice)).recipeName], [null, "secret"]);
  assert.equal((await shop(home, day(0), day(0))).added, 0);
});

test("someone without a household gets a plan of their own", async () => {
  const solo = await createUser("solo");
  const [first, again] = await Promise.all([ok(solo.call("get", "/me/planner")), ok(solo.call("get", "/me/planner"))]);
  assert.deepEqual([first.isPersonal, first.householdId], [true, again.householdId]);
  await plan(solo, first.householdId, "crepes", day(0));
  assert.equal((await shop(first.householdId, day(0), day(0), solo)).added, 3);
  assert.deepEqual((await ok(solo.call("get", "/households"))).data, []);
  await ok(solo.call("post", `/households/${first.householdId}/members`, { username: "bob" }), 403);
  await ok(solo.call("post", `/households/${first.householdId}/invitations`, { username: "bob" }), 403);

  const shared = await createHousehold(solo, "À deux");
  assert.deepEqual(await ok(solo.call("get", "/me/planner")), { householdId: shared, isPersonal: false });
  await prisma.user.delete({ where: { id: solo.id } });
  assert.equal(await prisma.household.count({ where: { id: first.householdId } }), 0);
});

test("recipes that are easy to take away can be found", async () => {
  const slugs = async (query: string) => (await ok(alice.call("get", `/recipes?limit=100&${query}`))).data.map((recipe: any) => recipe.slug);
  assert.deepEqual(await slugs("isPortable=true"), ["crepes"]);
  assert.ok(!(await slugs("isPortable=false")).includes("crepes"));
  await ok(alice.call("patch", "/recipes/crepes", { isPortable: null }));
  assert.deepEqual(await slugs("isPortable=true"), []);
});
