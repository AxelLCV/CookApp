import type { Allergen, Diet, Ingredient } from "../generated/prisma/client.js";

// "UNKNOWN" is never treated as a yes: someone with an allergy must be able to
// tell "none" from "nobody has checked".
export type Fit = "YES" | "NO" | "UNKNOWN";

export type DietaryData = Pick<Ingredient, "allergens" | "allergensChecked" | "origin" | "containsPork" | "containsAlcohol">;
export type DietaryNeeds = { diets: Diet[]; allergies: Allergen[] };

const FROM_THE_SEA: Allergen[] = ["FISH", "CRUSTACEANS", "MOLLUSCS"];

const EXCLUDED_BY_DIET = {
  VEGAN: { origins: ["ANIMAL_PRODUCT", "FISH", "MEAT"], allergens: ["MILK", "EGGS", ...FROM_THE_SEA] },
  VEGETARIAN: { origins: ["FISH", "MEAT"], allergens: FROM_THE_SEA },
  PESCATARIAN: { origins: ["MEAT"], allergens: [] },
} satisfies Partial<Record<Diet, { origins: DietaryData["origin"][]; allergens: Allergen[] }>>;

// The least favourable answer wins.
export function worstFit(fits: Fit[]): Fit {
  if (fits.includes("NO")) return "NO";
  return fits.includes("UNKNOWN") ? "UNKNOWN" : "YES";
}

export function isFreeOf(ingredient: DietaryData, allergen: Allergen): Fit {
  if (ingredient.allergens.includes(allergen)) return "NO";
  return ingredient.allergensChecked ? "YES" : "UNKNOWN";
}

export function fitsDiet(ingredient: DietaryData, diet: Diet): Fit {
  const { origin, containsPork, containsAlcohol, allergens } = ingredient;
  if (diet === "NO_ALCOHOL") {
    return containsAlcohol === null ? "UNKNOWN" : containsAlcohol ? "NO" : "YES";
  }
  if (diet === "NO_PORK") {
    if (containsPork !== null) return containsPork ? "NO" : "YES";
    return origin === null || origin === "MEAT" ? "UNKNOWN" : "YES";
  }
  const excluded: { origins: DietaryData["origin"][]; allergens: Allergen[] } = EXCLUDED_BY_DIET[diet];
  if (containsPork || excluded.origins.includes(origin) || excluded.allergens.some((allergen) => allergens.includes(allergen))) {
    return "NO";
  }
  return origin === null ? "UNKNOWN" : "YES";
}

export function fitsNeeds(ingredient: DietaryData, needs: DietaryNeeds): Fit {
  return worstFit([
    ...needs.allergies.map((allergen) => isFreeOf(ingredient, allergen)),
    ...needs.diets.map((diet) => fitsDiet(ingredient, diet)),
  ]);
}

// Out-of-season checks only concern ingredients that have a season.
export function isSeasonal(ingredient: { seasonMonths: number[] }): boolean {
  return ingredient.seasonMonths.length > 0 && ingredient.seasonMonths.length < 12;
}
