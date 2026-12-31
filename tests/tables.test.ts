import assert from "node:assert/strict";
import { test } from "node:test";
import { recipeBody, startTestApp } from "./helpers.js";

const { prisma, french, english, createUser } = await startTestApp();
const admin = await createUser("admin", french.id, ["USER", "ADMIN"]);
const englishAdmin = await createUser("english-admin", english.id, ["ADMIN"]);
const user = await createUser("user");

const ok = async (request: PromiseLike<any>, status: number) => {
  const res = await request;
  assert.equal(res.status, status, res.text);
  return res.body.result;
};
const add = async (table: string, body: object): Promise<number> => (await ok(admin.call("post", `/${table}`, body), 201)).id;
const nameOf = (item: any) => item.translations[0]?.name;

const departmentId = await add("departments", { name: "Rayon de base" });
const categoryId = await add("categories", { name: "Catégorie de base" });
const drinkId = await add("beverage-categories", { name: "Boisson de base" });
const image = "https://example.com/photo.jpg";

const tables: Record<string, object> = {
  departments: {},
  categories: {},
  units: { type: "QUANTITY" },
  tags: { categoryId },
  ingredients: { departmentId, density: 0.9, averageWeight: 10, image },
  ustensils: { image },
  "beverage-categories": {},
  "meal-types": { position: 50 },
  beverages: { categoryId: drinkId, country: "France", region: "Bourgogne", image },
};

for (const [table, extra] of Object.entries(tables)) {
  test(`${table}: create, read, rename, translate and delete`, async () => {
    const id = await add(table, { name: "  Élément  ", ...extra });
    assert.equal(nameOf(await ok(user.call("get", `/${table}/${id}`), 200)), "Élément");
    // Not translated yet: shown in French rather than without a name.
    assert.equal(nameOf(await ok(englishAdmin.call("get", `/${table}/${id}`), 200)), "Élément");

    await ok(englishAdmin.call("patch", `/${table}/${id}`, { name: "Item" }), 200);
    await ok(admin.call("patch", `/${table}/${id}`, { name: "Élément 2" }), 200);
    assert.equal(nameOf(await ok(englishAdmin.call("get", `/${table}/${id}`), 200)), "Item");
    assert.equal(nameOf(await ok(user.call("get", `/${table}/${id}`), 200)), "Élément 2");

    const found = await ok(user.call("get", `/${table}?search=element`), 200);
    assert.deepEqual(found.map((item: { id: number }) => item.id), [id]);

    await ok(user.call("post", `/${table}`, { name: "Interdit", ...extra }), 403);
    await ok(user.call("delete", `/${table}/${id}`), 403);
    await ok(admin.call("delete", `/${table}/${id}`), 204);
    await ok(user.call("get", `/${table}/${id}`), 404);
  });

  test(`${table}: empty and duplicate names are refused`, async () => {
    const id = await add(table, { name: "Unique", ...extra });
    const other = await add(table, { name: "Autre", ...extra });
    await ok(admin.call("post", `/${table}`, { name: "", ...extra }), 422);
    await ok(admin.call("post", `/${table}`, { name: "   ", ...extra }), 422);
    await ok(admin.call("post", `/${table}`, { name: " UNIQUE ", ...extra }), 409);
    await ok(admin.call("patch", `/${table}/${other}`, { name: "unique" }), 409);
    // Changing the case of its own name is fine, and so is a name that only looks like a pattern.
    await ok(admin.call("patch", `/${table}/${id}`, { name: "UNIQUE" }), 200);
    await add(table, { name: "Uni_ue", ...extra });
    await add(table, { name: "%", ...extra });
  });

  test(`${table}: a malformed id never touches another item`, async () => {
    const id = await add(table, { name: "Intact", ...extra });
    for (const bad of [`${id}.5`, "0", "-1", "abc", "99999999999"]) {
      await ok(admin.call("delete", `/${table}/${bad}`), 422);
    }
    await ok(admin.call("delete", `/${table}/2147483647`), 404);
    await ok(user.call("get", `/${table}/${id}`), 200);
  });
}

test("lists are alphabetical and can be paged", async () => {
  for (const name of ["zeste", "Éclair", "eau", "Abricot"]) await add("tags", { name: `tri ${name}`, categoryId });
  const names = (await ok(user.call("get", "/tags?search=tri"), 200)).map(nameOf);
  assert.deepEqual(names, ["tri Abricot", "tri eau", "tri Éclair", "tri zeste"]);
  const page = await user.call("get", "/tags?search=tri&limit=3&page=2");
  assert.deepEqual(page.body.result.map(nameOf), ["tri zeste"]);
  assert.equal(page.body.meta.totalPages, 2);
});

test("photos and optional values can be removed", async () => {
  const id = await add("ingredients", { name: "Avec photo", departmentId, density: 1, averageWeight: 5, image });
  await ok(admin.call("patch", `/ingredients/${id}`, { image: null, density: null, averageWeight: null }), 200);
  const { image: noImage, density, averageWeight } = await ok(user.call("get", `/ingredients/${id}`), 200);
  assert.deepEqual([noImage, density, averageWeight], [null, null, null]);
});

test("a tag comes with its category", async () => {
  const id = await add("tags", { name: "Avec catégorie", categoryId });
  const tag = await ok(user.call("get", `/tags/${id}`), 200);
  assert.equal(nameOf(tag.category), "Catégorie de base");
  await ok(admin.call("delete", `/categories/${categoryId}`), 409);
});

test("beverages: same name from another region is allowed, and partial translations keep the name", async () => {
  const id = await add("beverages", { categoryId: drinkId, name: "Pinot noir", country: "France", region: "Alsace" });
  await add("beverages", { categoryId: drinkId, name: "Pinot noir", country: "France", region: "Bourgogne" });
  await ok(admin.call("post", "/beverages", { categoryId: drinkId, name: "pinot noir", country: "france", region: "Alsace" }), 409);
  await ok(admin.call("patch", `/beverages/${id}`, { region: "Bourgogne" }), 409);

  await ok(englishAdmin.call("patch", `/beverages/${id}`, { region: "Alsace (EN)" }), 200);
  const wine = await ok(englishAdmin.call("get", `/beverages/${id}`), 200);
  assert.deepEqual(
    [wine.translations[0].name, wine.translations[0].country, wine.translations[0].region],
    ["Pinot noir", "France", "Alsace (EN)"]
  );
});

test("linking to something that doesn't exist says not found", async () => {
  await ok(admin.call("post", "/tags", { name: "Orphelin", categoryId: 999999 }), 404);
  await ok(admin.call("post", "/ingredients", { name: "Orphelin", departmentId: 999999 }), 404);
});

test("units and ingredients can be deleted despite conversions and allowed units, but not when a recipe uses them", async () => {
  const a = await add("units", { name: "ua", type: "WEIGHT" });
  const b = await add("units", { name: "ub", type: "WEIGHT" });
  const ingredientId = await add("ingredients", { name: "Lié", departmentId });
  await ok(admin.call("post", `/units/${a}/conversions`, { targetUnitId: b, factor: 2 }), 201);
  await ok(admin.call("post", `/ingredients/${ingredientId}/units`, { unitId: a, isDefault: true }), 201);
  await ok(admin.call("post", `/ingredients/${ingredientId}/units`, { unitId: b, isDefault: true }), 201);
  const { units } = await ok(user.call("get", `/ingredients/${ingredientId}`), 200);
  assert.deepEqual(units.filter((unit: any) => unit.isDefault).map((unit: any) => unit.unitId), [b]);

  await ok(user.call("post", "/recipes", recipeBody("uses-them", { ingredients: [{ ingredientId, unitId: b, quantity: 1 }] })), 201);
  await ok(admin.call("delete", `/units/${b}`), 409);
  await ok(admin.call("delete", `/ingredients/${ingredientId}`), 409);
  await ok(admin.call("delete", `/units/${a}`), 204);
  await ok(user.call("delete", "/recipes/uses-them"), 204);
  await ok(admin.call("delete", `/ingredients/${ingredientId}`), 204);
  await ok(admin.call("delete", `/units/${b}`), 204);
});

test("the units to offer for an ingredient come with it, the first one by default", async () => {
  const a = await add("units", { name: "offered a", type: "WEIGHT" });
  const b = await add("units", { name: "offered b", type: "WEIGHT" });
  const unitsOf = async (id: number) =>
    (await ok(user.call("get", `/ingredients/${id}`), 200)).units.map((unit: any) => [unit.unitId, unit.isDefault]).sort();
  const id = await add("ingredients", { name: "Avec unités", departmentId, unitIds: [b, a] });
  assert.deepEqual(await unitsOf(id), [[a, false], [b, true]].sort());

  // Left out, they stay. Sent, they replace the whole list.
  await ok(admin.call("patch", `/ingredients/${id}`, { density: 1 }), 200);
  assert.equal((await unitsOf(id)).length, 2);
  await ok(admin.call("patch", `/ingredients/${id}`, { unitIds: [a] }), 200);
  assert.deepEqual(await unitsOf(id), [[a, true]]);
  await ok(admin.call("patch", `/ingredients/${id}`, { unitIds: [] }), 200);
  assert.deepEqual(await unitsOf(id), []);
  await ok(admin.call("post", "/ingredients", { name: "Unité inconnue", departmentId, unitIds: [999999] }), 404);
});

test("deleting an ingredient keeps its name on shopping lists", async () => {
  const ingredientId = await add("ingredients", { name: "Sel fin", departmentId });
  const { id } = await ok(user.call("post", "/households", { name: "Maison" }), 201);
  await ok(user.call("post", `/households/${id}/shopping-list`, { ingredientId }), 201);
  await ok(admin.call("delete", `/ingredients/${ingredientId}`), 204);
  const [item] = (await user.call("get", `/households/${id}/shopping-list`)).body.data;
  assert.deepEqual([item.ingredientId, item.customLabel], [null, "Sel fin"]);
  await assert.rejects(prisma.shoppingListItem.update({ where: { id: item.id }, data: { customLabel: null } }));
});

test("conversions follow chains, stay consistent, and use the ingredient between types", async () => {
  const unit = (name: string, type: string, code?: string) => add("units", { name, type, code });
  const [g, kg] = [await unit("g", "WEIGHT", "g"), await unit("kg", "WEIGHT")];
  const [ml, cl, l] = [await unit("ml", "VOLUME", "ml"), await unit("cl", "VOLUME"), await unit("l", "VOLUME")];
  const piece = await unit("pièce", "QUANTITY", "piece");
  const link = (from: number, to: number, factor: number) => admin.call("post", `/units/${from}/conversions`, { targetUnitId: to, factor });
  await ok(link(kg, g, 1000), 201);
  await ok(link(l, ml, 1000), 201);
  await ok(link(l, cl, 100), 201);

  const convert = (from: number, to: number, quantity: number, ingredientId?: number) =>
    user.call("get", `/units/convert?fromUnitId=${from}&toUnitId=${to}&quantity=${quantity}${ingredientId ? `&ingredientId=${ingredientId}` : ""}`);
  const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
  close(await ok(convert(cl, ml, 3), 200), 30);
  close(await ok(convert(g, kg, 500), 200), 0.5);

  const conflict = await link(cl, ml, 7);
  assert.equal(conflict.body.error.code, "CONVERSION_CONFLICT");
  await ok(link(cl, ml, 10), 201);
  await ok(link(kg, kg, 1), 422);
  await ok(link(kg, l, 1), 422);
  await ok(link(kg, 999999, 1), 404);
  // Entered the other way round, it replaces the first one.
  await ok(link(g, kg, 0.001), 201);
  assert.equal(await prisma.conversionUnit.count({ where: { OR: [{ baseId: g }, { targetId: g }] } }), 1);
  await ok(admin.call("patch", `/units/${kg}`, { type: "VOLUME" }), 409);

  const oil = await add("ingredients", { name: "Huile", departmentId, density: 0.9 });
  const egg = await add("ingredients", { name: "Œuf", departmentId, averageWeight: 50 });
  await ok(convert(l, kg, 1), 404);
  close(await ok(convert(l, kg, 2, oil), 200), 1.8);
  close(await ok(convert(kg, piece, 1, egg), 200), 20);
  await ok(convert(l, kg, 1, egg), 404);
});

test("the starter data can be added twice, and reuses what exists", async () => {
  const { seed } = await import("../prisma/seed.js");
  const counts = async () => [
    await prisma.language.count(), await prisma.unit.count(), await prisma.conversionUnit.count(),
    await prisma.department.count(), await prisma.ingredient.count(),
  ];
  await seed(prisma);
  const first = await counts();
  await seed(prisma);
  assert.deepEqual(await counts(), first);
  assert.equal(await prisma.unitTranslation.count({ where: { name: "kg", languageId: french.id } }), 1);
  assert.equal(await prisma.ingredientTranslation.count({ where: { name: "Œuf" } }), 1);
  assert.ok((await prisma.unit.findUnique({ where: { code: "kg" } })));
});
