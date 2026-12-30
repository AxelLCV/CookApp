import { pathToFileURL } from "node:url";
import type { Allergen, IngredientOrigin, PrismaClient, UnitType } from "../src/generated/prisma/client.js";
import { findFactor } from "../src/utils/conversions.js";
import { normalizeText } from "../src/utils/text.js";

// Starter data: languages, units with their conversions, departments and basic
// ingredients. Run it with `npm run seed`. It only adds what is missing, so it
// can be run again, and on a database that already has data: an item is
// recognised by its name (or one of its aliases) and never renamed.

type Names = { fr: string; en: string; aliases?: string[] };

const UNITS: (Names & { code: string; type: UnitType })[] = [
  { code: "g", type: "WEIGHT", fr: "g", en: "g", aliases: ["gramme", "grammes", "gram", "grams", "gr"] },
  { code: "kg", type: "WEIGHT", fr: "kg", en: "kg", aliases: ["kilo", "kilos", "kilogramme", "kilogrammes", "kilogram"] },
  { code: "ml", type: "VOLUME", fr: "ml", en: "ml", aliases: ["millilitre", "millilitres", "milliliter"] },
  { code: "cl", type: "VOLUME", fr: "cl", en: "cl", aliases: ["centilitre", "centilitres", "centiliter"] },
  { code: "l", type: "VOLUME", fr: "l", en: "l", aliases: ["litre", "litres", "liter"] },
  { code: "tsp", type: "VOLUME", fr: "c. à café", en: "tsp", aliases: ["cuillère à café", "cuillères à café", "cac", "c.à.c", "càc", "teaspoon"] },
  { code: "tbsp", type: "VOLUME", fr: "c. à soupe", en: "tbsp", aliases: ["cuillère à soupe", "cuillères à soupe", "cas", "c.à.s", "càs", "tablespoon"] },
  { code: "piece", type: "QUANTITY", fr: "pièce", en: "piece", aliases: ["pièces", "pieces", "unité", "unités", "unit"] },
];

// 1 `from` = `factor` `to`
const CONVERSIONS = [
  { from: "kg", to: "g", factor: 1000 },
  { from: "l", to: "ml", factor: 1000 },
  { from: "cl", to: "ml", factor: 10 },
  { from: "tsp", to: "ml", factor: 5 },
  { from: "tbsp", to: "ml", factor: 15 },
];

const DEPARTMENTS = {
  produce: { fr: "Fruits et légumes", en: "Fruit and vegetables" },
  dairy: { fr: "Crèmerie", en: "Dairy", aliases: ["Produits laitiers", "Frais"] },
  meat: { fr: "Boucherie", en: "Meat", aliases: ["Viande", "Viandes"] },
  fish: { fr: "Poissonnerie", en: "Fish", aliases: ["Poisson", "Poissons"] },
  bakery: { fr: "Boulangerie", en: "Bakery" },
  grocery: { fr: "Épicerie", en: "Groceries", aliases: ["Épicerie salée", "Épicerie sucrée"] },
  spices: { fr: "Épices et condiments", en: "Spices and condiments", aliases: ["Épices", "Condiments"] },
  frozen: { fr: "Surgelés", en: "Frozen food" },
  drinks: { fr: "Boissons", en: "Drinks" },
} satisfies Record<string, Names>;

// Approximate values for 100 g of the raw product: kcal, protein, carbs, fat.
// Seasons are those of France.
type Details = { origin?: IngredientOrigin; allergens?: Allergen[]; per100g?: [number, number, number, number]; seasonMonths?: number[] };

const DETAILS: Record<string, Details> = {
  "Oignon": { origin: "PLANT", per100g: [40, 1.1, 9.3, 0.1] },
  "Ail": { origin: "PLANT", per100g: [149, 6.4, 33, 0.5] },
  "Carotte": { origin: "PLANT", per100g: [41, 0.9, 9.6, 0.2] },
  "Pomme de terre": { origin: "PLANT", per100g: [77, 2, 17, 0.1] },
  "Tomate": { origin: "PLANT", per100g: [18, 0.9, 3.9, 0.2], seasonMonths: [6, 7, 8, 9] },
  "Courgette": { origin: "PLANT", per100g: [17, 1.2, 3.1, 0.3], seasonMonths: [6, 7, 8, 9] },
  "Citron": { origin: "PLANT", per100g: [29, 1.1, 9.3, 0.3] },
  "Pomme": { origin: "PLANT", per100g: [52, 0.3, 14, 0.2], seasonMonths: [9, 10, 11, 12, 1, 2, 3] },
  "Beurre": { origin: "ANIMAL_PRODUCT", allergens: ["MILK"], per100g: [717, 0.9, 0.1, 81] },
  "Lait": { origin: "ANIMAL_PRODUCT", allergens: ["MILK"], per100g: [47, 3.4, 4.9, 1.6] },
  "Crème fraîche": { origin: "ANIMAL_PRODUCT", allergens: ["MILK"], per100g: [292, 2.4, 2.9, 30] },
  "Œuf": { origin: "ANIMAL_PRODUCT", allergens: ["EGGS"], per100g: [143, 12.6, 0.7, 9.5] },
  // Made with calf rennet, so not vegetarian for many people: left to an admin.
  "Parmesan": { allergens: ["MILK"], per100g: [392, 36, 3.2, 26] },
  "Poulet": { origin: "MEAT", per100g: [120, 22.5, 0, 2.6] },
  "Bœuf haché": { origin: "MEAT", per100g: [215, 18.6, 0, 15] },
  "Lardons": { origin: "MEAT", per100g: [280, 16, 0.8, 24] },
  "Saumon": { origin: "FISH", allergens: ["FISH"], per100g: [208, 20, 0, 13] },
  "Farine": { origin: "PLANT", allergens: ["GLUTEN"], per100g: [364, 10, 76, 1] },
  "Sucre": { origin: "PLANT", per100g: [400, 0, 100, 0] },
  "Riz": { origin: "PLANT", per100g: [365, 7.1, 80, 0.7] },
  "Pâtes": { allergens: ["GLUTEN"], per100g: [371, 13, 75, 1.5] },
  "Huile d'olive": { origin: "PLANT", per100g: [884, 0, 0, 100] },
  "Sel": { origin: "PLANT", per100g: [0, 0, 0, 0] },
  "Poivre": { origin: "PLANT", per100g: [251, 10, 64, 3.3] },
  "Moutarde": { origin: "PLANT", allergens: ["MUSTARD", "SULPHITES"], per100g: [150, 7, 4, 11] },
};

const MEAL_TYPES = [
  { code: "lunch", position: 20, fr: "Déjeuner", en: "Lunch" },
  { code: "dinner", position: 40, fr: "Dîner", en: "Dinner" },
];

const BEVERAGE_CATEGORIES: (Names & { code: string })[] = [
  { code: "wine", fr: "Vin", en: "Wine", aliases: ["Vins", "Wines"] },
  { code: "beer", fr: "Bière", en: "Beer", aliases: ["Bières", "Beers"] },
  { code: "cider", fr: "Cidre", en: "Cider", aliases: ["Cidres"] },
  { code: "spirit", fr: "Spiritueux", en: "Spirits", aliases: ["Alcools forts", "Alcool fort"] },
  { code: "cocktail", fr: "Cocktail", en: "Cocktail", aliases: ["Cocktails"] },
  { code: "tea", fr: "Thé et infusion", en: "Tea", aliases: ["Thé", "Thés", "Infusion", "Teas"] },
  { code: "coffee", fr: "Café", en: "Coffee", aliases: ["Cafés"] },
  { code: "juice", fr: "Jus", en: "Juice", aliases: ["Jus de fruits", "Juices"] },
  { code: "soft-drink", fr: "Soda", en: "Soft drink", aliases: ["Sodas", "Boisson gazeuse"] },
  { code: "water", fr: "Eau", en: "Water", aliases: ["Eaux"] },
];

const USTENSILS: Names[] = [
  { fr: "Four", en: "Oven" },
  { fr: "Micro-ondes", en: "Microwave", aliases: ["Four à micro-ondes"] },
  { fr: "Mixeur plongeant", en: "Hand blender" },
  { fr: "Blender", en: "Blender" },
  { fr: "Robot de cuisine", en: "Food processor", aliases: ["Robot"] },
  { fr: "Batteur électrique", en: "Electric whisk", aliases: ["Batteur"] },
  { fr: "Mijoteuse", en: "Slow cooker" },
  { fr: "Autocuiseur", en: "Pressure cooker", aliases: ["Cocotte-minute"] },
  { fr: "Friteuse à air", en: "Air fryer", aliases: ["Airfryer"] },
  { fr: "Casserole", en: "Saucepan" },
  { fr: "Grande marmite", en: "Large pot", aliases: ["Marmite", "Faitout"] },
  { fr: "Cocotte", en: "Casserole dish" },
  { fr: "Poêle", en: "Frying pan" },
  { fr: "Wok", en: "Wok" },
  { fr: "Plat à gratin", en: "Gratin dish" },
  { fr: "Plaque de cuisson", en: "Baking tray", aliases: ["Plaque à pâtisserie"] },
  { fr: "Moule à gâteau", en: "Cake tin" },
  { fr: "Moule à tarte", en: "Tart tin" },
  { fr: "Balance de cuisine", en: "Kitchen scales", aliases: ["Balance"] },
];

// density in g/ml, averageWeight in grams for one piece; both approximate.
const INGREDIENTS: (Names & { department: keyof typeof DEPARTMENTS; density?: number; averageWeight?: number })[] = [
  { department: "produce", fr: "Oignon", en: "Onion", averageWeight: 120 },
  { department: "produce", fr: "Ail", en: "Garlic", averageWeight: 5 },
  { department: "produce", fr: "Carotte", en: "Carrot", averageWeight: 80 },
  { department: "produce", fr: "Pomme de terre", en: "Potato", averageWeight: 150 },
  { department: "produce", fr: "Tomate", en: "Tomato", averageWeight: 120 },
  { department: "produce", fr: "Courgette", en: "Courgette", averageWeight: 250 },
  { department: "produce", fr: "Citron", en: "Lemon", averageWeight: 100 },
  { department: "produce", fr: "Pomme", en: "Apple", averageWeight: 150 },
  { department: "dairy", fr: "Beurre", en: "Butter", density: 0.91 },
  { department: "dairy", fr: "Lait", en: "Milk", density: 1.03 },
  { department: "dairy", fr: "Crème fraîche", en: "Crème fraîche", density: 1 },
  { department: "dairy", fr: "Œuf", en: "Egg", averageWeight: 55 },
  { department: "dairy", fr: "Parmesan", en: "Parmesan" },
  { department: "meat", fr: "Poulet", en: "Chicken" },
  { department: "meat", fr: "Bœuf haché", en: "Minced beef" },
  { department: "meat", fr: "Lardons", en: "Bacon lardons" },
  { department: "fish", fr: "Saumon", en: "Salmon" },
  { department: "grocery", fr: "Farine", en: "Flour", density: 0.55 },
  { department: "grocery", fr: "Sucre", en: "Sugar", density: 0.85 },
  { department: "grocery", fr: "Riz", en: "Rice", density: 0.8 },
  { department: "grocery", fr: "Pâtes", en: "Pasta" },
  { department: "grocery", fr: "Huile d'olive", en: "Olive oil", density: 0.92 },
  { department: "spices", fr: "Sel", en: "Salt", density: 1.2 },
  { department: "spices", fr: "Poivre", en: "Pepper", density: 0.5 },
  { department: "spices", fr: "Moutarde", en: "Mustard", density: 1.05 },
];

export async function seed(prisma: PrismaClient) {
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
  // French names are also compared without accents ("Creme fraiche"), but only
  // to avoid adding a near-duplicate.
  const findExisting = <T extends { translations: { name: string }[] }>(items: T[], names: Names) => {
    const known = [names.fr, names.en, ...(names.aliases ?? [])].map(normalizeText);
    return items.find((item) => item.translations.some(({ name }) => known.includes(normalizeText(name))));
  };

  const existingUnits = await prisma.unit.findMany({ include: { translations: true } });
  const unitIds = new Map<string, number>();
  for (const { code, type, ...names } of UNITS) {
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

  const existingCategories = await prisma.beverageCategory.findMany({ include: { translations: true } });
  for (const { code, ...names } of BEVERAGE_CATEGORIES) {
    const existing = existingCategories.find((category) => category.code === code)
      ?? findExisting(existingCategories.filter((category) => !category.code), names);
    if (!existing) {
      await prisma.beverageCategory.create({ data: { code, translations: texts(names) } });
    } else {
      // The wine category exists from the start, but without a name on a new database.
      const translations = existing.translations.length === 0 ? texts(names) : undefined;
      await prisma.beverageCategory.update({ where: { id: existing.id }, data: { code, translations } });
    }
  }

  const existingUstensils = await prisma.ustensil.findMany({ include: { translations: true } });
  for (const names of USTENSILS) {
    if (!findExisting(existingUstensils, names)) {
      await prisma.ustensil.create({ data: { translations: texts(names) } });
    }
  }

  const existingIngredients = await prisma.ingredient.findMany({ include: { translations: true } });
  for (const { department, density, averageWeight, ...names } of INGREDIENTS) {
    const { per100g, ...details } = DETAILS[names.fr] ?? {};
    const [calories, protein, carbs, fat] = per100g ?? [];
    const nutrition = { calories, protein, carbs, fat };
    const existing = findExisting(existingIngredients, names);
    if (!existing) {
      // Allergens are listed but not marked as checked: products vary, so
      // someone has to confirm them before a recipe is called safe.
      await prisma.ingredient.create({
        data: { departmentId: departmentIds.get(department)!, density, averageWeight, ...nutrition, ...details, translations: texts(names) },
      });
    } else if (per100g && [existing.calories, existing.protein, existing.carbs, existing.fat].every((value) => value === null)) {
      await prisma.ingredient.update({ where: { id: existing.id }, data: nutrition });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { prisma } = await import("../src/config/prisma.js");
  await seed(prisma);
  await prisma.$disconnect();
  console.log("Starter data is in place.");
}
