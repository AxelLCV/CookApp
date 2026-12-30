import assert from "node:assert/strict";
import { test } from "node:test";
import { recipeBody, startTestApp } from "./helpers.js";

const { prisma, french, english, createUser } = await startTestApp();
const alice = await createUser("alice");
const bob = await createUser("bob");
const admin = await createUser("admin", french.id, ["USER", "ADMIN"]);

type User = typeof alice;
const create = async (user: User, slug: string, extra: object = {}) => {
  const res = await user.call("post", "/recipes", recipeBody(slug, extra));
  assert.equal(res.status, 201, res.text);
  return res.body.result as { id: number; isPublished: boolean };
};
const slugsSeenBy = async (user: User, query = "") => {
  const res = await user.call("get", `/recipes?limit=100${query}`);
  assert.equal(res.status, 200, res.text);
  return res.body.data.map((recipe: { slug: string }) => recipe.slug) as string[];
};

test("a recipe is published unless it is created as a draft", async () => {
  assert.equal((await create(alice, "default-published")).isPublished, true);
  assert.equal((await create(alice, "created-draft", { isPublished: false })).isPublished, false);
});

test("only the author and admins can see a draft", async () => {
  await create(alice, "secret", { isPublished: false });

  assert.ok((await slugsSeenBy(alice)).includes("secret"));
  assert.ok(!(await slugsSeenBy(bob)).includes("secret"));
  assert.ok(!(await slugsSeenBy(bob, `&authorId=${alice.id}`)).includes("secret"));
  assert.ok(!(await slugsSeenBy(bob, "&search=secret")).includes("secret"));

  assert.equal((await alice.call("get", "/recipes/secret")).status, 200);
  assert.equal((await admin.call("get", "/recipes/secret")).status, 200);
  assert.equal((await bob.call("get", "/recipes/secret")).status, 404);
  assert.equal((await bob.call("post", "/recipes/secret/favorite")).status, 404);
  assert.equal((await bob.call("get", "/recipes/secret/reviews")).status, 404);
  assert.equal((await bob.call("post", "/recipes/secret/reviews", { note: 4, description: "Bon" })).status, 404);
});

test("someone else's draft can't be inserted into a recipe", async () => {
  const draft = await create(alice, "private-sauce", { isPublished: false });
  const stage = [{ type: "recipe", recipeId: draft.id }];
  assert.equal((await bob.call("post", "/recipes", recipeBody("thief", { stage }))).status, 404);
  await create(bob, "honest");
  assert.equal((await bob.call("patch", "/recipes/honest", { stage })).status, 404);
});

test("a recipe unpublished later is hidden inside other people's recipes, which stay editable", async () => {
  const sauce = await create(alice, "shared-sauce");
  const stage = [{ type: "recipe", recipeId: sauce.id }, { type: "text", text: "Servir" }];
  await create(bob, "pasta", { stage });
  assert.equal((await bob.call("get", "/recipes/pasta")).body.result.steps.length, 2);

  assert.equal((await alice.call("patch", "/recipes/shared-sauce", { isPublished: false })).status, 200);
  const steps = (await bob.call("get", "/recipes/pasta")).body.result.steps;
  assert.deepEqual(steps.map((step: { type: string }) => step.type), ["text"]);
  assert.equal((await bob.call("patch", "/recipes/pasta", { stage })).status, 200);
});

test("an author's own draft is shown inside their published recipe", async () => {
  const base = await create(alice, "base-draft", { isPublished: false });
  await create(alice, "cake", { stage: [{ type: "recipe", recipeId: base.id }] });
  assert.equal((await bob.call("get", "/recipes/cake")).body.result.steps.length, 1);
});

test("a recipe with reviews can be deleted, along with its reviews", async () => {
  const { id } = await create(alice, "reviewed");
  assert.equal((await bob.call("post", "/recipes/reviewed/reviews", { note: 4, description: "Bon" })).status, 200);
  assert.equal((await alice.call("delete", "/recipes/reviewed")).status, 204);
  assert.equal(await prisma.review.count({ where: { recipeId: id } }), 0);
});

test("a recipe used in another recipe can't be deleted until it is removed from it", async () => {
  const dough = await create(alice, "dough");
  await create(bob, "pie", { stage: [{ type: "recipe", recipeId: dough.id }] });

  const refused = await alice.call("delete", "/recipes/dough");
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, "RECIPE_IN_USE");
  assert.equal(refused.body.error.details.usedInRecipes, 1);
  // The database refuses too, even if something bypasses the check above.
  await assert.rejects(prisma.recipe.delete({ where: { id: dough.id } }));

  assert.equal((await bob.call("delete", "/recipes/pie")).status, 204);
  assert.equal((await alice.call("delete", "/recipes/dough")).status, 204);
});

// Texts of a recipe's steps, in order, as { fr, en }.
const textsOf = async (slug: string) => {
  const recipe = await prisma.recipe.findUniqueOrThrow({
    where: { slug },
    include: { steps: { orderBy: { position: "asc" }, include: { translations: true } } },
  });
  return recipe.steps.map((step) => {
    const text = (languageId: number) => step.translations.find((t) => t.languageId === languageId)?.text;
    return { fr: text(french.id), en: text(english.id) };
  });
};
const text = (value: string, id?: number) => ({ type: "text", text: value, ...(id === undefined ? {} : { id }) });

// A French recipe with steps A, B, C, translated into English by an admin.
const createTranslated = async (slug: string) => {
  await create(alice, slug, { stage: [text("A"), text("B"), text("C")] });
  await prisma.user.update({ where: { id: admin.id }, data: { languageId: english.id } });
  const res = await admin.call("patch", `/recipes/${slug}`, { stage: [text("A-en"), text("B-en"), text("C-en")] });
  assert.equal(res.status, 200, res.text);
};

test("translating the steps keeps the original language", async () => {
  await createTranslated("t-translate");
  assert.deepEqual(await textsOf("t-translate"), [{ fr: "A", en: "A-en" }, { fr: "B", en: "B-en" }, { fr: "C", en: "C-en" }]);
});

test("rewording, moving, adding and removing steps keeps the right translations", async () => {
  await createTranslated("t-edit");
  await alice.call("patch", "/recipes/t-edit", { stage: [text("A"), text("B2"), text("C")] });
  assert.deepEqual(await textsOf("t-edit"), [{ fr: "A", en: "A-en" }, { fr: "B2", en: "B-en" }, { fr: "C", en: "C-en" }]);

  await alice.call("patch", "/recipes/t-edit", { stage: [text("C"), text("New"), text("A"), text("B2")] });
  assert.deepEqual(await textsOf("t-edit"), [
    { fr: "C", en: "C-en" }, { fr: "New", en: undefined }, { fr: "A", en: "A-en" }, { fr: "B2", en: "B-en" },
  ]);

  await alice.call("patch", "/recipes/t-edit", { stage: [text("B2")] });
  assert.deepEqual(await textsOf("t-edit"), [{ fr: "B2", en: "B-en" }]);
});

test("step ids match steps that were both moved and reworded", async () => {
  await createTranslated("t-ids");
  const [a, b, c] = (await alice.call("get", "/recipes/t-ids")).body.result.steps.map((step: { id: number }) => step.id);
  const res = await alice.call("patch", "/recipes/t-ids", { stage: [text("C2", c), text("A2", a)] });
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(await textsOf("t-ids"), [{ fr: "C2", en: "C-en" }, { fr: "A2", en: "A-en" }]);
  assert.equal((await alice.call("patch", "/recipes/t-ids", { stage: [text("X", b)] })).status, 422);
});

test("favoritedByMe=false doesn't filter on favorites", async () => {
  await create(alice, "liked");
  await create(alice, "not-liked");
  await bob.call("post", "/recipes/liked/favorite");
  assert.deepEqual(await slugsSeenBy(bob, "&favoritedByMe=true"), ["liked"]);
  assert.ok((await slugsSeenBy(bob, "&favoritedByMe=false")).includes("not-liked"));
});

test("editing a recipe sets modifiedAt", async () => {
  await create(alice, "dated");
  assert.equal((await alice.call("get", "/recipes/dated")).body.result.modifiedAt, null);
  await alice.call("patch", "/recipes/dated", { part: 6 });
  assert.ok((await alice.call("get", "/recipes/dated")).body.result.modifiedAt);
});

test("portions must be at least 1 and times can't be negative", async () => {
  for (const bad of [{ part: 0 }, { part: -2 }, { preparationTime: -1 }, { cookingTime: -1 }, { restTime: -1 }]) {
    assert.equal((await alice.call("post", "/recipes", recipeBody("bad", bad))).status, 422, JSON.stringify(bad));
  }
  await create(alice, "no-rest", { restTime: 0 });
});
