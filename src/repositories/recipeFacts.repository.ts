import { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { Measures } from "../utils/conversions.js";
import type { ViewerNeeds } from "../utils/recipeFacts.js";

const factSelect = {
  id: true,
  part: true,
  isDivisible: true,
  ingredients: { select: { quantity: true, unitId: true, ingredient: true } },
  steps: { where: { subRecipeId: { not: null } }, select: { subRecipeId: true, subRecipePortions: true } },
} satisfies Prisma.RecipeSelect;

export type FactNode = Prisma.RecipeGetPayload<{ select: typeof factSelect }>;

export class RecipeFactsRepository {
  constructor(private prisma: PrismaClient) {}

  // These recipes and every recipe nested in them, one query per level.
  async findNodes(ids: number[]): Promise<Map<number, FactNode>> {
    const nodes = new Map<number, FactNode>();
    let missing = ids;
    while (missing.length > 0) {
      const level = await this.prisma.recipe.findMany({ where: { id: { in: missing } }, select: factSelect });
      level.forEach((node) => nodes.set(node.id, node));
      missing = [...new Set(level.flatMap((node) => node.steps.map((step) => step.subRecipeId!)))].filter((id) => !nodes.has(id));
    }
    return nodes;
  }

  async findMeasures(): Promise<Measures> {
    const [units, conversions] = await Promise.all([
      this.prisma.unit.findMany({ select: { id: true, type: true, code: true } }),
      this.prisma.conversionUnit.findMany(),
    ]);
    return { units, conversions };
  }

  async findNeeds(userId: string): Promise<ViewerNeeds & { hideUnsuitable: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { diets: true, allergies: true, unsuitableRecipes: true, dislikedIngredients: { select: { ingredientId: true } } },
    });
    return {
      diets: user.diets,
      allergies: user.allergies,
      hideUnsuitable: user.unsuitableRecipes === "HIDE",
      dislikedIngredientIds: user.dislikedIngredients.map((item) => item.ingredientId),
    };
  }

  findIngredients() {
    return this.prisma.ingredient.findMany({
      select: {
        id: true, allergens: true, allergensChecked: true, origin: true,
        containsPork: true, containsAlcohol: true, seasonMonths: true,
      },
    });
  }

  // Recipes that contain one of these ingredients, directly or through the
  // recipes inserted in them. With `orUnlisted`, also those where a recipe has
  // no ingredient list at all.
  async findRecipeIdsWith(ingredientIds: number[], { orUnlisted = false } = {}): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<{ id: number }[]>`
      WITH RECURSIVE found(id) AS (
        SELECT r.id FROM recipes r
        WHERE EXISTS (SELECT 1 FROM recipes_ingredients i WHERE i.recipe_id = r.id AND i.ingredient_id = ANY(${ingredientIds}::int[]))
          OR (${orUnlisted}::boolean
            AND NOT EXISTS (SELECT 1 FROM recipes_ingredients i WHERE i.recipe_id = r.id)
            AND NOT EXISTS (SELECT 1 FROM recipes_steps s WHERE s.recipe_id = r.id AND s.sub_recipe_id IS NOT NULL))
        UNION
        SELECT s.recipe_id FROM recipes_steps s JOIN found ON s.sub_recipe_id = found.id
      )
      SELECT id FROM found`;
    return rows.map((row) => row.id);
  }
}
