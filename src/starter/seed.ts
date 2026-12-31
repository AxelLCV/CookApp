import { Prisma } from "../generated/prisma/client.js";
import { findFactor } from "../utils/conversions.js";
import { normalizeText } from "../utils/text.js";
import { INGREDIENTS, priceUnitOf } from "./ingredients.js";
import { BEVERAGES, CONVERSIONS, COUNTRIES, DEPARTMENTS, MEAL_TYPES, TAGS, UNITS, USTENSILS, type Names } from "./lists.js";

// Adds the starter data. It only adds what is missing, so it can be run again,
// and on a database that already has data: an item is recognised by its name (or
// one of its aliases) and never renamed. On an existing ingredient, only what
// nobody has filled in is completed. New items are added a table at a time: one
// by one, it would take thousands of trips to the database.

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

  if (!fr.isActive || !en.isActive) {
    await prisma.language.updateMany({ where: { id: { in: [fr.id, en.id] } }, data: { isActive: true } });
  }

  const texts = ({ fr: french, en: english }: Names) => [{ name: french, languageId: fr.id }, { name: english, languageId: en.id }];
  /** The names of the rows just created, in the same order as the items. */
  const namesOf = <T>(rows: { id: number }[], items: readonly Names[], link: (id: number) => T) =>
    rows.flatMap(({ id }, index) => texts(items[index]!).map((text) => ({ ...text, ...link(id) })));
  // By its name in the same language first ("Raisin" isn't the same in French
  // and in English), then by an alias.
  const findByName = <T extends Item>(items: T[], names: Names) =>
    items.find(({ translations }) =>
      translations.some(({ name, languageId }) => toKey(name) === toKey(languageId === en.id ? names.en : names.fr)));
  const findExisting = <T extends Item>(items: T[], names: Names) => {
    const aliases = (names.aliases ?? []).map(toKey);
    return findByName(items, names) ?? items.find(({ translations }) => translations.some(({ name }) => aliases.includes(toKey(name))));
  };

  const select = { id: true };
  const existingUnits = await prisma.unit.findMany({ include: { translations: true } });
  const unitIds = new Map<string, number>();
  const newUnits: (typeof UNITS)[number][] = [];
  for (const unit of UNITS) {
    const existing = existingUnits.find(({ code }) => code === unit.code)
      ?? findExisting(existingUnits.filter(({ type, code }) => type === unit.type && !code), unit);
    if (!existing) {
      newUnits.push(unit);
      continue;
    }
    if (!existing.code) await prisma.unit.update({ where: { id: existing.id }, data: { code: unit.code } });
    unitIds.set(unit.code, existing.id);
  }
  const unitRows = await prisma.unit.createManyAndReturn({ data: newUnits.map(({ code, type }) => ({ code, type })), select });
  await prisma.unitTranslation.createMany({ data: namesOf(unitRows, newUnits, (unitId) => ({ unitId })) });
  newUnits.forEach(({ code }, index) => unitIds.set(code, unitRows[index]!.id));

  const conversions = await prisma.conversionUnit.findMany();
  const newConversions = CONVERSIONS.flatMap(({ from, to, factor }) => {
    const conversion = { baseId: unitIds.get(from)!, targetId: unitIds.get(to)!, factor };
    if (findFactor(conversions, conversion.baseId, conversion.targetId) !== null) return [];
    conversions.push(conversion);
    return [conversion];
  });
  await prisma.conversionUnit.createMany({ data: newConversions });

  const existingDepartments = await prisma.department.findMany({ include: { translations: true } });
  const departmentIds = new Map<string, number>();
  for (const [key, names] of Object.entries<Names>(DEPARTMENTS)) {
    const department = findExisting(existingDepartments, names)
      ?? await prisma.department.create({ data: { translations: { create: texts(names) } } });
    departmentIds.set(key, department.id);
  }

  // Lunch and dinner exist from the start, but without a name on a new database.
  for (const { code, position, ...names } of MEAL_TYPES) {
    const existing = await prisma.mealType.findUnique({ where: { code }, include: { translations: true } });
    if (!existing) {
      await prisma.mealType.create({ data: { code, position, translations: { create: texts(names) } } });
    } else if (existing.translations.length === 0) {
      await prisma.mealType.update({ where: { code }, data: { translations: { create: texts(names) } } });
    }
  }

  const existingUstensils = await prisma.ustensil.findMany({ include: { translations: true } });
  const newUstensils = USTENSILS.filter((names) => !findExisting(existingUstensils, names));
  const ustensilRows = await prisma.ustensil.createManyAndReturn({ data: newUstensils.map(() => ({})), select });
  await prisma.ustensilTranslation.createMany({ data: namesOf(ustensilRows, newUstensils, (ustensilId) => ({ ustensilId })) });

  const existingFamilies = await prisma.category.findMany({ include: { translations: true } });
  const existingTags = await prisma.tag.findMany({ include: { translations: true } });
  for (const { tags, ...names } of TAGS) {
    const missing = tags.filter((tag) => !findExisting(existingTags, tag));
    if (missing.length === 0) continue;
    const family = findExisting(existingFamilies, names) ?? await prisma.category.create({ data: { translations: { create: texts(names) } } });
    const rows = await prisma.tag.createManyAndReturn({ data: missing.map(() => ({ categoryId: family.id })), select });
    await prisma.tagTranslation.createMany({ data: namesOf(rows, missing, (tagId) => ({ tagId })) });
  }

  const existingCountries = await prisma.country.findMany({ include: { translations: true } });
  const existingRegions = await prisma.region.findMany({ include: { translations: true } });
  const countryIds = new Map<string, number>(), regionIds = new Map<string, number>();
  const newRegions: (Names & { key: string; countryId: number })[] = [];
  for (const [key, { regions, ...names }] of Object.entries(COUNTRIES)) {
    const { id: countryId } = findExisting(existingCountries, names) ?? await prisma.country.create({ data: { translations: { create: texts(names) } } });
    countryIds.set(key, countryId);
    for (const [regionKey, regionNames] of Object.entries<Names>(regions)) {
      const region = findExisting(existingRegions.filter((item) => item.countryId === countryId), regionNames);
      if (region) regionIds.set(`${key}/${regionKey}`, region.id);
      else newRegions.push({ ...regionNames, key: `${key}/${regionKey}`, countryId });
    }
  }
  const regionRows = await prisma.region.createManyAndReturn({ data: newRegions.map(({ countryId }) => ({ countryId })), select });
  await prisma.regionTranslation.createMany({ data: namesOf(regionRows, newRegions, (regionId) => ({ regionId })) });
  newRegions.forEach(({ key }, index) => regionIds.set(key, regionRows[index]!.id));

  const existingCategories = await prisma.beverageCategory.findMany({ include: { translations: true } });
  const existingBeverages = await prisma.beverage.findMany({ include: { translations: true } });
  for (const { code, drinks, ...names } of BEVERAGES) {
    const existing = existingCategories.find((category) => category.code === code)
      ?? findExisting(existingCategories.filter((category) => !category.code), names);
    // The wine category exists from the start, but without a name on a new database.
    const translations = existing?.translations.length ? undefined : { create: texts(names) };
    const { id: categoryId } = existing
      ? await prisma.beverageCategory.update({ where: { id: existing.id }, data: { code, translations } })
      : await prisma.beverageCategory.create({ data: { code, translations } });
    const placeOf = ({ from }: (typeof drinks)[number]) => ({ countryId: countryIds.get(from?.[0] ?? ""), regionId: regionIds.get(from?.join("/") ?? "") });
    const missing = drinks.filter((drink) => !findExisting(existingBeverages, drink));
    const rows = await prisma.beverage.createManyAndReturn({ data: missing.map((drink) => ({ categoryId, ...placeOf(drink) })), select });
    await prisma.beverageTranslation.createMany({ data: namesOf(rows, missing, (beverageId) => ({ beverageId })) });
    for (const drink of drinks) {
      const known = findExisting(existingBeverages, drink);
      if (known && drink.from && known.countryId === null && known.regionId === null) {
        await prisma.beverage.update({ where: { id: known.id }, data: placeOf(drink) });
      }
    }
  }

  const existingIngredients = await prisma.ingredient.findMany({ include: { translations: true, units: true } });
  const newIngredients: { item: Names; row: Prisma.IngredientCreateManyInput; units: { unitId: number; isDefault: boolean }[] }[] = [];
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
    const units = usual.map((code, index) => ({ unitId: unitIds.get(code)!, isDefault: index === 0 }));

    const existing = findExisting(existingIngredients, item);
    if (!existing) {
      newIngredients.push({
        item, units,
        row: { departmentId: departmentIds.get(department)!, ...nutrition, ...facts, ...price, allergens, allergensChecked: true, seasonMonths: season },
      });
      continue;
    }

    const data: Prisma.IngredientUncheckedUpdateInput = Object.fromEntries(
      Object.entries(facts).filter(([key, value]) => value !== null && existing[key as keyof typeof facts] === null));
    if (Object.keys(nutrition).every((key) => existing[key as keyof typeof nutrition] === null)) Object.assign(data, nutrition);
    if (existing.seasonMonths.length === 0 && season.length > 0) data.seasonMonths = season;
    if (existing.units.length === 0) data.units = { create: units };
    if (existing.price === null) Object.assign(data, price);
    // Someone's own answer stays. Otherwise what they had listed is kept too.
    if (!existing.allergensChecked) {
      data.allergens = [...new Set([...existing.allergens, ...allergens])];
      data.allergensChecked = true;
    }
    if (Object.keys(data).length > 0) await prisma.ingredient.update({ where: { id: existing.id }, data });
  }

  const ingredientRows = await prisma.ingredient.createManyAndReturn({ data: newIngredients.map(({ row }) => row), select });
  await prisma.ingredientTranslation.createMany({ data: namesOf(ingredientRows, newIngredients.map(({ item }) => item), (ingredientId) => ({ ingredientId })) });
  await prisma.ingredientUnit.createMany({
    data: ingredientRows.flatMap(({ id }, index) => newIngredients[index]!.units.map((unit) => ({ ingredientId: id, ...unit }))),
  });
}
