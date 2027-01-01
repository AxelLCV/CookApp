import { Allergen, Diet } from "../generated/prisma/enums.js";
import type { FactNode } from "../repositories/recipeFacts.repository.js";
import { findIngredientFactor, gramsPerUnit, Measures } from "./conversions.js";
import { DietaryNeeds, Fit, fitsDiet, isFreeOf, isSeasonal, worstFit } from "./dietary.js";
import { portionsInserted, portionsMade } from "./portions.js";

export type ViewerNeeds = DietaryNeeds & { dislikedIngredientIds: number[] };

const ALLERGENS = Object.values(Allergen);
const DIETS = Object.values(Diet);
const NUTRIENTS = ["calories", "protein", "carbs", "fat"] as const;

const round = (value: number, decimals: number) => Number(value.toFixed(decimals));

// What can be worked out from a recipe's ingredients, including those of the
// recipes inserted in it. `nodes` must hold the recipe and everything below it.
// Optional ingredients count like the others.
export function computeRecipeFacts(rootId: number, nodes: Map<number, FactNode>, measures: Measures, needs: ViewerNeeds) {
  const { lines, isListComplete } = collectLines(rootId, nodes);
  const ingredients = [...new Map(lines.map(({ ingredient }) => [ingredient.id, ingredient])).values()];

  // Without a full ingredient list, "no nuts found" proves nothing.
  const overall = (fits: Fit[]) => worstFit(isListComplete ? fits : [...fits, "UNKNOWN"]);
  const allergenFits = new Map(ALLERGENS.map((allergen) => [allergen, overall(ingredients.map((item) => isFreeOf(item, allergen)))]));
  const diets = Object.fromEntries(
    DIETS.map((diet) => [diet, overall(ingredients.map((item) => fitsDiet(item, diet)))])
  ) as Record<Diet, Fit>;

  const conflicts = {
    allergens: needs.allergies.filter((allergen) => allergenFits.get(allergen) === "NO"),
    diets: needs.diets.filter((diet) => diets[diet] === "NO"),
  };
  const verdict = worstFit([
    ...needs.allergies.map((allergen) => allergenFits.get(allergen)!),
    ...needs.diets.map((diet) => diets[diet]),
  ]);
  const hasNeeds = needs.allergies.length + needs.diets.length > 0;

  return {
    dietary: {
      allergens: ALLERGENS.filter((allergen) => allergenFits.get(allergen) === "NO"),
      // false: there may be other allergens than those listed.
      isComplete: isListComplete && ingredients.every((item) => item.allergensChecked),
      diets,
    },
    suitability: {
      // null: this user has no diet or allergy.
      status: !hasNeeds ? null : ({ YES: "SUITABLE", NO: "UNSUITABLE", UNKNOWN: "UNKNOWN" } as const)[verdict],
      ...conflicts,
      dislikedIngredientIds: ingredients.map((item) => item.id).filter((id) => needs.dislikedIngredientIds.includes(id)),
    },
    nutrition: computeNutrition(lines, isListComplete, nodes.get(rootId)?.part ?? 1, measures),
    estimatedCost: computeCost(lines, isListComplete, nodes.get(rootId)?.part ?? 1, measures),
    seasonMonths: computeSeason(ingredients),
  };
}

type Line = { quantity: number; unitId: number; ingredient: FactNode["ingredients"][number]["ingredient"] };

// Everything needed to make this many portions: more, if one of the recipes can
// only be made whole.
export function collectLines(rootId: number, nodes: Map<number, FactNode>, portions = nodes.get(rootId)?.part ?? 1) {
  const lines: Line[] = [];
  let isListComplete = true;

  const visit = (id: number, wanted: number, path: number[]) => {
    const node = nodes.get(id);
    if (!node || path.includes(id)) {
      isListComplete = false;
      return;
    }
    if (node.ingredients.length === 0 && node.steps.length === 0) isListComplete = false;
    const made = portionsMade(node, wanted);
    const scale = node.part > 0 ? made / node.part : 1;
    for (const line of node.ingredients) lines.push({ ...line, quantity: line.quantity * scale });
    for (const step of node.steps) visit(step.subRecipeId!, portionsInserted(node.part, made, step.subRecipePortions), [...path, id]);
  };
  visit(rootId, portions, []);
  return { lines, isListComplete };
}

// For one portion; null when nothing is known. isComplete = false means that
// some ingredients are missing from the total.
function computeNutrition(lines: Line[], isListComplete: boolean, part: number, measures: Measures) {
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  let isComplete = isListComplete;
  let counted = 0;
  for (const { ingredient, quantity, unitId } of lines) {
    const gramsPer = gramsPerUnit(measures, unitId, ingredient);
    for (const nutrient of NUTRIENTS) {
      const per100g = ingredient[nutrient];
      if (gramsPer === null || per100g === null) {
        isComplete = false;
      } else {
        totals[nutrient] += (quantity * gramsPer * per100g) / 100;
        counted++;
      }
    }
  }
  if (counted === 0) return null;
  return {
    calories: round(totals.calories / part, 0),
    protein: round(totals.protein / part, 1),
    carbs: round(totals.carbs / part, 1),
    fat: round(totals.fat / part, 1),
    isComplete,
  };
}

function computeCost(lines: Line[], isListComplete: boolean, part: number, measures: Measures) {
  let total = 0;
  let isComplete = isListComplete;
  let counted = 0;
  for (const { ingredient, quantity, unitId } of lines) {
    const { price, priceQuantity, priceUnitId } = ingredient;
    const factor = priceUnitId === null ? null : findIngredientFactor(measures, unitId, priceUnitId, ingredient);
    if (price === null || !priceQuantity || factor === null) {
      isComplete = false;
    } else {
      total += (quantity * factor * price) / priceQuantity;
      counted++;
    }
  }
  if (counted === 0) return null;
  return { total: round(total, 2), perPortion: round(total / part, 2), isComplete };
}

// Months when every seasonal ingredient is in season; null if none has a season.
function computeSeason(ingredients: { seasonMonths: number[] }[]): number[] | null {
  const seasonal = ingredients.filter(isSeasonal);
  if (seasonal.length === 0) return null;
  return seasonal[0]!.seasonMonths
    .filter((month) => seasonal.every((item) => item.seasonMonths.includes(month)))
    .sort((a, b) => a - b);
}
