import { Prisma } from "../generated/prisma/client.js";
import { findFactor } from "../utils/conversions.js";
import { normalizeText } from "../utils/text.js";
import { INGREDIENTS, priceUnitOf } from "./ingredients.js";
import { RECIPES } from "./recipes.js";
import { BEVERAGES, CONVERSIONS, COUNTRIES, DEPARTMENTS, MEAL_TYPES, TAGS, UNITS, USTENSILS, type Names } from "./lists.js";

// Adds the starter data. It only adds what is missing, so it can be run again,
// and on a database that already has data: an item is recognised by its name (or
// one of its aliases) and never renamed. On an existing ingredient, only what
// nobody has filled in is completed.

type Item = { translations: { name: string; languageId: number }[] };

/** Without accents nor plurals, to avoid adding a near-duplicate. */
export const toKey = (name: string) => normalizeText(name).replace(/(\p{L}{2})[sx](?!\p{L})/gu, "$1").replace(/[’'\-\s]+/g, " ");

export async function seed(prisma: Prisma.TransactionClient) {
  const language = async (code: string, data: { locale: string; nativeName: string; latinName: string }) =>
    (await prisma.language.findFirst({
      // Stored as "fr" or "fr-FR", depending on the database.
      where: { OR: [{ code: { equals: code, mode: "insensitive" } }, { code: { startsWith: `${code}-`, mode: "insensitive" } }] },
      orderBy: { id: "asc" },
    })) ??
    prisma.language.create({ data: { code, ...data } });
  const fr = await language("fr", { locale: "fr-FR", nativeName: "Français", latinName: "French" });
  const en = await language("en", { locale: "en-GB", nativeName: "English", latinName: "English" });

  const texts = ({ fr: french, en: english }: Names) => ({
    create: [{ name: french, languageId: fr.id }, { name: english, languageId: en.id }],
  });
  // By its name in the same language first ("Raisin" isn't the same in French
  // and in English), then by an alias.
  const findByName = <T extends Item>(items: T[], names: Names) =>
    items.find(({ translations }) =>
      translations.some(({ name, languageId }) => toKey(name) === toKey(languageId === en.id ? names.en : names.fr)));
  const findExisting = <T extends Item>(items: T[], names: Names) => {
    const aliases = (names.aliases ?? []).map(toKey);
    return findByName(items, names) ?? items.find(({ translations }) => translations.some(({ name }) => aliases.includes(toKey(name))));
  };

  const existingUnits = await prisma.unit.findMany({ include: { translations: true } });
  const unitIds = new Map<string, number>();
  for (const { code, type, ...names } of UNITS as readonly (Names & { code: string; type: (typeof UNITS)[number]["type"] })[]) {
    const existing = existingUnits.find((unit) => unit.code === code)
      ?? findExisting(existingUnits.filter((unit) => unit.type === type && !unit.code), names);
    if (existing && !existing.code) {
      await prisma.unit.update({ where: { id: existing.id }, data: { code } });
    }
    const unit = existing ?? await prisma.unit.create({ data: { code, type, translations: texts(names) } });
    unitIds.set(code, unit.id);
  }

  for (const { from, to, factor } of CONVERSIONS) {
    const [baseId, targetId] = [unitIds.get(from)!, unitIds.get(to)!];
    if (findFactor(await prisma.conversionUnit.findMany(), baseId, targetId) === null) {
      await prisma.conversionUnit.create({ data: { baseId, targetId, factor } });
    }
  }

  const existingDepartments = await prisma.department.findMany({ include: { translations: true } });
  const departmentIds = new Map<string, number>();
  for (const [key, names] of Object.entries(DEPARTMENTS)) {
    const department = findExisting(existingDepartments, names)
      ?? await prisma.department.create({ data: { translations: texts(names) } });
    departmentIds.set(key, department.id);
  }

  // Lunch and dinner exist from the start, but without a name on a new database.
  for (const { code, position, ...names } of MEAL_TYPES) {
    const existing = await prisma.mealType.findUnique({ where: { code }, include: { translations: true } });
    if (!existing) {
      await prisma.mealType.create({ data: { code, position, translations: texts(names) } });
    } else if (existing.translations.length === 0) {
      await prisma.mealType.update({ where: { code }, data: { translations: texts(names) } });
    }
  }

  const existingUstensils = await prisma.ustensil.findMany({ include: { translations: true } });
  for (const names of USTENSILS) {
    if (!findExisting(existingUstensils, names)) {
      await prisma.ustensil.create({ data: { translations: texts(names) } });
    }
  }

  const existingFamilies = await prisma.category.findMany({ include: { translations: true } });
  const existingTags = await prisma.tag.findMany({ include: { translations: true } });
  for (const { tags, ...names } of TAGS) {
    const missing = tags.filter((tag) => !findExisting(existingTags, tag));
    if (missing.length === 0) continue;
    const family = findExisting(existingFamilies, names) ?? await prisma.category.create({ data: { translations: texts(names) } });
    for (const tag of missing) {
      await prisma.tag.create({ data: { categoryId: family.id, translations: texts(tag) } });
    }
  }

  const existingCountries = await prisma.country.findMany({ include: { translations: true } });
  const existingRegions = await prisma.region.findMany({ include: { translations: true } });
  const countryIds = new Map<string, number>(), regionIds = new Map<string, number>();
  for (const [key, { regions, ...names }] of Object.entries(COUNTRIES)) {
    const { id: countryId } = findExisting(existingCountries, names) ?? await prisma.country.create({ data: { translations: texts(names) } });
    countryIds.set(key, countryId);
    for (const [regionKey, regionNames] of Object.entries<Names>(regions)) {
      const region = findExisting(existingRegions.filter((item) => item.countryId === countryId), regionNames)
        ?? await prisma.region.create({ data: { countryId, translations: texts(regionNames) } });
      regionIds.set(`${key}/${regionKey}`, region.id);
    }
  }

  const existingCategories = await prisma.beverageCategory.findMany({ include: { translations: true } });
  const existingBeverages = await prisma.beverage.findMany({ include: { translations: true } });
  for (const { code, drinks, ...names } of BEVERAGES) {
    const existing = existingCategories.find((category) => category.code === code)
      ?? findExisting(existingCategories.filter((category) => !category.code), names);
    // The wine category exists from the start, but without a name on a new database.
    const translations = existing?.translations.length ? undefined : texts(names);
    const category = existing
      ? await prisma.beverageCategory.update({ where: { id: existing.id }, data: { code, translations } })
      : await prisma.beverageCategory.create({ data: { code, translations } });
    for (const { from: [country, region] = [], ...drink } of drinks) {
      const place = { countryId: countryIds.get(country ?? ""), regionId: regionIds.get(`${country}/${region}`) };
      const known = findExisting(existingBeverages, drink);
      if (!known) {
        await prisma.beverage.create({ data: { categoryId: category.id, ...place, translations: texts(drink) } });
      } else if (country && known.countryId === null && known.regionId === null) {
        await prisma.beverage.update({ where: { id: known.id }, data: place });
      }
    }
  }

  const existingIngredients = await prisma.ingredient.findMany({ include: { translations: true, units: true } });
  for (const { department, per100g: [calories, protein, carbs, fat], ...item } of INGREDIENTS) {
    const { allergens = [], season = [] } = item;
    const nutrition = { calories, protein, carbs, fat };
    const facts = {
      density: item.density ?? null,
      averageWeight: item.piece ?? null,
      origin: item.origin,
      containsPork: item.pork ?? null,
      containsAlcohol: item.alcohol,
    };
    const price = { price: item.price, priceQuantity: 1, priceUnitId: unitIds.get(priceUnitOf(item))! };
    const usual = item.units ?? (item.piece ? ["piece", "g"] as const : ["g", "kg"] as const);
    const units = { create: usual.map((code, index) => ({ unitId: unitIds.get(code)!, isDefault: index === 0 })) };

    const existing = findExisting(existingIngredients, item);
    if (!existing) {
      await prisma.ingredient.create({
        data: {
          departmentId: departmentIds.get(department)!, ...nutrition, ...facts, ...price, allergens, allergensChecked: true,
          seasonMonths: season, units, translations: texts(item),
        },
      });
      continue;
    }

    const data: Prisma.IngredientUncheckedUpdateInput = Object.fromEntries(
      Object.entries(facts).filter(([key, value]) => value !== null && existing[key as keyof typeof facts] === null));
    if (Object.keys(nutrition).every((key) => existing[key as keyof typeof nutrition] === null)) Object.assign(data, nutrition);
    if (existing.seasonMonths.length === 0 && season.length > 0) data.seasonMonths = season;
    if (existing.units.length === 0) data.units = units;
    if (existing.price === null) Object.assign(data, price);
    // Someone's own answer stays. Otherwise what they had listed is kept too.
    if (!existing.allergensChecked) {
      data.allergens = [...new Set([...existing.allergens, ...allergens])];
      data.allergensChecked = true;
    }
    if (Object.keys(data).length > 0) await prisma.ingredient.update({ where: { id: existing.id }, data });
  }

  await addRecipes();

  // Not made by anyone in the app, so only an admin can edit or delete them.
  async function addRecipes() {
    const known = new Set((await prisma.recipe.findMany({ select: { slug: true } })).map(({ slug }) => slug));
    const missing = RECIPES.filter((recipe) => !known.has(toSlug(recipe.en)));
    if (missing.length === 0) return;

    // Read again, to include what has just been added.
    const translations = true;
    const [ingredients, tags, ustensils, beverages] = [
      await prisma.ingredient.findMany({ select: { id: true, translations } }), await prisma.tag.findMany({ select: { id: true, translations } }),
      await prisma.ustensil.findMany({ select: { id: true, translations } }), await prisma.beverage.findMany({ select: { id: true, translations } }),
    ];
    const finder = (items: (Item & { id: number })[], starters: Names[]) => (name: string) => {
      const starter = starters.find((item) => item.fr === name);
      const id = starter && findExisting(items, starter)?.id;
      if (!id) throw new Error(`No starter item is called "${name}"`);
      return id;
    };
    const ingredientId = finder(ingredients, INGREDIENTS);
    const tagId = finder(tags, TAGS.flatMap((family) => family.tags));
    const ustensilId = finder(ustensils, USTENSILS);
    const beverageId = finder(beverages, BEVERAGES.flatMap((category) => category.drinks));
    const unique = (ids: number[]) => [...new Set(ids)];

    for (const recipe of missing) {
      const [preparationTime, cookingTime, restTime = 0] = recipe.minutes;
      const { id: recipeId, ingredients: lines } = await prisma.recipe.create({
        data: {
          slug: toSlug(recipe.en), part: recipe.part, difficulty: recipe.difficulty ?? "EASY", isPortable: recipe.isPortable ?? false,
          preparationTime, cookingTime, restTime,
          translations: { create: [
            { name: recipe.fr, description: recipe.about.fr, languageId: fr.id }, { name: recipe.en, description: recipe.about.en, languageId: en.id },
          ] },
          ingredients: { create: recipe.ingredients.map(([name, quantity, unit, { isOptional = false } = {}], position) => ({
            position, quantity, isOptional, ingredientId: ingredientId(name), unitId: unitIds.get(unit)!,
          })) },
          tags: { create: unique(recipe.tags.map(tagId)).map((id) => ({ tagId: id })) },
          ustensils: { create: unique(recipe.ustensils.map(ustensilId)).map((id) => ({ ustensilId: id })) },
          beverages: { create: unique((recipe.beverages ?? []).map(beverageId)).map((id) => ({ beverageId: id })) },
        },
        select: { id: true, ingredients: { select: { id: true, position: true } } },
      });
      const lineIds = new Map(lines.map(({ id, position }) => [position, id]));
      for (const [position, [french, english, uses, minutes]] of recipe.steps.entries()) {
        await prisma.recipeStep.create({
          data: {
            recipeId, position, timerSeconds: minutes ? minutes * 60 : null,
            translations: { create: [{ text: french, languageId: fr.id }, { text: english, languageId: en.id }] },
            ingredients: { create: uses.map((place) => ({ lineId: lineIds.get(place)! })) },
          },
        });
      }
    }
  }
}

/** "Moules marinières" gives "moules-marinieres". */
export const toSlug = (name: string) => normalizeText(name).replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
