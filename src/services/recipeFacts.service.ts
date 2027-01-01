import type { Prisma } from "../generated/prisma/client.js";
import { RecipeFactsRepository } from "../repositories/recipeFacts.repository.js";
import { IngredientAmounts } from "../utils/amounts.js";
import { DietaryNeeds, fitsNeeds, isSeasonal } from "../utils/dietary.js";
import { computeRecipeFacts } from "../utils/recipeFacts.js";

const CLEAR_UNITS = ["g", "kg", "ml", "cl", "dl", "l", "tbsp", "tsp", "piece"];

// Allergens, diets, nutrition, cost and seasons: worked out from the
// ingredients on each request, so they follow any change made to them.
export class RecipeFactsService {
  constructor(private repo: RecipeFactsRepository) {}

  async getFacts(recipeIds: number[], userId: string) {
    if (recipeIds.length === 0) return new Map<number, ReturnType<typeof computeRecipeFacts>>();
    const [nodes, measures, needs] = await Promise.all([
      this.repo.findNodes(recipeIds),
      this.repo.findMeasures(),
      this.repo.findNeeds(userId),
    ]);
    return new Map(recipeIds.map((id) => [id, computeRecipeFacts(id, nodes, measures, needs)]));
  }

  // Adds up the lines of the same ingredient. Weights aren't added to pieces:
  // "2 and 100 g" says more than "3.25". In the clearest of the units used:
  // 125 g and 2 knobs make 155 g.
  async sumLines<T extends { ingredientId: number; unitId: number; quantity: number }>(lines: T[]) {
    const measures = await this.repo.findMeasures();
    const sums = new Map<number, { lines: T[]; amounts: IngredientAmounts }>();
    for (const line of lines) {
      const sum = sums.get(line.ingredientId) ?? { lines: [], amounts: new IngredientAmounts({ density: null, averageWeight: null }, measures) };
      sum.lines.push(line);
      sum.amounts.add(line);
      sums.set(line.ingredientId, sum);
    }
    const codeOf = (unitId: number) => measures.units.find((unit) => unit.id === unitId)?.code ?? "";
    const rank = (unitId: number) => (CLEAR_UNITS.includes(codeOf(unitId)) ? CLEAR_UNITS.indexOf(codeOf(unitId)) : CLEAR_UNITS.length);
    return [...sums.values()].map(({ lines, amounts }) => {
      // The last one wins when several convert into each other.
      const used = [...new Set(lines.map((line) => line.unitId))].sort((a, b) => rank(b) - rank(a));
      if (used.length > amounts.amounts.length) used.forEach((unitId) => amounts.convertTo(unitId));
      return { lines, amounts: amounts.amounts };
    });
  }

  // Whether these recipes suit each of these users: by user, then by recipe.
  async getSuitabilities(recipeIds: number[], userIds: string[]) {
    const nodes = await this.repo.findNodes(recipeIds);
    const noMeasures = { units: [], conversions: [] };
    const results = new Map<string, Map<number, ReturnType<typeof computeRecipeFacts>["suitability"]>>();
    for (const userId of userIds) {
      const needs = await this.repo.findNeeds(userId);
      results.set(userId, new Map(recipeIds.map((id) => [id, computeRecipeFacts(id, nodes, noMeasures, needs).suitability])));
    }
    return results;
  }

  // Only recipes known to respect these needs: a doubt excludes the recipe.
  async respects(needs: DietaryNeeds): Promise<Prisma.RecipeWhereInput> {
    if (needs.allergies.length + needs.diets.length === 0) return {};
    const ingredients = await this.repo.findIngredients();
    const doubtful = ingredients.filter((item) => fitsNeeds(item, needs) !== "YES").map((item) => item.id);
    return { id: { notIn: await this.repo.findRecipeIdsWith(doubtful, { orUnlisted: true }) } };
  }

  // Recipes that suit this user for sure, without anything they dislike.
  async suits(userId: string): Promise<Prisma.RecipeWhereInput> {
    const needs = await this.repo.findNeeds(userId);
    const disliked = needs.dislikedIngredientIds.length > 0 ? await this.repo.findRecipeIdsWith(needs.dislikedIngredientIds) : [];
    return { AND: [await this.respects(needs), { id: { notIn: disliked } }] };
  }

  // For users who chose to hide them: leaves out the recipes known to be
  // unsuitable, except their own. Doubtful ones stay, flagged as such.
  async hidesUnsuitable(userId: string): Promise<Prisma.RecipeWhereInput> {
    const needs = await this.repo.findNeeds(userId);
    if (!needs.hideUnsuitable || needs.allergies.length + needs.diets.length === 0) return {};
    const ingredients = await this.repo.findIngredients();
    const excluded = ingredients.filter((item) => fitsNeeds(item, needs) === "NO").map((item) => item.id);
    return { OR: [{ authorId: userId }, { id: { notIn: await this.repo.findRecipeIdsWith(excluded) } }] };
  }

  // At least one ingredient in season that month, and none out of season.
  async inSeason(month: number): Promise<Prisma.RecipeWhereInput> {
    const seasonal = (await this.repo.findIngredients()).filter(isSeasonal);
    const idsWhere = (isIn: boolean) => seasonal.filter((item) => item.seasonMonths.includes(month) === isIn).map((item) => item.id);
    const [wanted, unwanted] = [await this.repo.findRecipeIdsWith(idsWhere(true)), await this.repo.findRecipeIdsWith(idsWhere(false))];
    return { id: { in: wanted, notIn: unwanted } };
  }
}
