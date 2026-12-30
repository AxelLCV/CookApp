import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { PrismaClient } from "../generated/prisma/client.js";
import { FactNode, RecipeFactsRepository } from "../repositories/recipeFacts.repository.js";
import { IngredientAmounts } from "../utils/amounts.js";
import { findIngredientFactor } from "../utils/conversions.js";
import { addDays, formatDay } from "../utils/dates.js";
import { assertHouseholdMember, lockHousehold } from "../utils/households.js";
import { collectLines } from "../utils/recipeFacts.js";
import { CookInput, Range } from "../validators/planner.schema.js";

type PlannedRecipe = { recipeId: number | null; recipeName: string | null; portions: number | null };
type Needed = { ingredient: FactNode["ingredients"][number]["ingredient"]; amounts: IngredientAmounts };

const round = (quantity: number) => Math.round(quantity * 100) / 100;

// What the meal plan needs, compared with what the household has: the shopping
// list before cooking, and the stock after.
export class PlanSuppliesService {
  constructor(private prisma: PrismaClient, private facts: RecipeFactsRepository) {}

  // Works out the shopping list again. Only the unticked items that came from
  // the plan are replaced: those added by hand or already ticked stay.
  async updateShoppingList(householdId: string, { from, to }: Range, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    const planned = await this.prisma.plannedMeal.findMany({
      where: { householdId, date: { gte: from, lte: to }, cookedAt: null, recipeId: { not: null } },
    });
    const { needed, withoutIngredients } = await this.findNeeded(planned);
    const defaultUnits = new Map(
      (await this.prisma.ingredientUnit.findMany({ where: { ingredientId: { in: [...needed.keys()] }, isDefault: true } }))
        .map((item) => [item.ingredientId, item.unitId])
    );

    const result = await this.prisma.$transaction(async (tx) => {
      await lockHousehold(tx, householdId);
      const [stock, bought] = [
        await tx.householdIngredient.findMany({ where: { householdId } }),
        // Ticked for these same meals. Older ticked items were for other dates.
        await tx.shoppingListItem.findMany({
          where: { householdId, isChecked: true, plannedFrom: { gte: from }, plannedTo: { lte: to } },
        }),
      ];
      const notCompared = new Set<number>();
      for (const { ingredientId, unitId, quantity } of [...stock, ...bought]) {
        if (ingredientId === null || unitId === null || quantity === null) continue;
        const need = needed.get(ingredientId);
        if (need && !need.amounts.subtract({ unitId, quantity })) notCompared.add(ingredientId);
      }

      const items = [...needed.values()]
        // The list shows them in this order, one department after the other.
        .sort((a, b) => a.ingredient.departmentId - b.ingredient.departmentId || a.ingredient.id - b.ingredient.id)
        .flatMap(({ ingredient, amounts }) => {
          const unitId = defaultUnits.get(ingredient.id);
          if (unitId !== undefined) amounts.convertTo(unitId);
          return amounts.amounts.map((amount) => ({ ingredientId: ingredient.id, unitId: amount.unitId, quantity: round(amount.quantity) }));
        })
        .filter((item) => item.quantity > 0);

      await tx.shoppingListItem.deleteMany({ where: { householdId, isChecked: false, plannedFrom: { not: null } } });
      await tx.shoppingListItem.createMany({
        data: items.map((item) => ({ ...item, householdId, addedById: userId, plannedFrom: from, plannedTo: to })),
      });
      return {
        from: formatDay(from),
        to: formatDay(to),
        added: items.length,
        // At home, but in a unit that can't be compared: listed in full.
        notComparedIngredientIds: [...notCompared],
        // Planned recipes whose ingredients are missing or incomplete.
        recipesWithoutIngredients: withoutIngredients,
      };
    });
    return { result };
  }

  // What a dish would take out of the stock, for the user to confirm or correct.
  async suggestStockUse(householdId: string, dishId: number, userId: string) {
    const { needed } = await this.findNeeded([await this.findDish(householdId, dishId, userId)]);
    const stock = await this.prisma.householdIngredient.findMany({
      where: { householdId, ingredientId: { in: [...needed.keys()] } },
      include: {
        ingredient: { select: { id: true, image: true, translations: { select: { name: true, languageId: true } } } },
        unit: { select: { id: true, translations: { select: { name: true, languageId: true } } } },
      },
      orderBy: { ingredientId: "asc" },
    });
    const result = stock.flatMap(({ ingredientId, unitId, quantity: inStock, ingredient, unit }) => {
      const used = needed.get(ingredientId)!.amounts.totalIn(unitId);
      return used === null ? [] : [{ ingredientId, unitId, quantity: round(Math.min(used, inStock)), inStock, ingredient, unit }];
    });
    return { result };
  }

  // Adds the dish to the cooking history of whoever marks it, and takes out of
  // the stock what they confirmed.
  async cook(householdId: string, dishId: number, { stockUse, note, cookedAt }: CookInput, userId: string) {
    const dish = await this.findDish(householdId, dishId, userId);
    if (dish.recipeName === null) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, { message: "Only a recipe can be marked as cooked" });
    }
    // Marked later on: it was cooked on the day of the meal.
    const now = new Date();
    const cookedOn = cookedAt ?? (addDays(dish.date, 1) <= now ? dish.date : now);
    const measures = await this.facts.findMeasures();

    await this.prisma.$transaction(async (tx) => {
      await lockHousehold(tx, householdId);
      const { count } = await tx.plannedMeal.updateMany({ where: { id: dishId, cookedAt: null }, data: { cookedAt: cookedOn } });
      if (count === 0) {
        throw new AppError(ErrorCodes.ALREADY_COOKED);
      }
      await tx.cookedRecipe.create({
        data: {
          userId, plannedMealId: dishId, recipeId: dish.recipeId, recipeName: dish.recipeName!,
          portions: dish.portions, cookedAt: cookedOn, note,
        },
      });
      for (const { ingredientId, unitId, quantity } of stockUse) {
        const where = { householdId_ingredientId: { householdId, ingredientId } };
        const stock = await tx.householdIngredient.findUnique({ where, include: { ingredient: true } });
        if (!stock) {
          throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND, { message: `Ingredient ${ingredientId} is not in the stock` });
        }
        const factor = findIngredientFactor(measures, unitId, stock.unitId, stock.ingredient);
        if (factor === null) {
          throw new AppError(ErrorCodes.CONVERSION_NOT_FOUND, { ingredientId });
        }
        const left = round(stock.quantity - quantity * factor);
        if (left > 0) {
          await tx.householdIngredient.update({ where, data: { quantity: left } });
        } else {
          await tx.householdIngredient.delete({ where });
        }
      }
    });
    return { result: { id: dishId, cookedAt: cookedOn } };
  }

  // For a dish marked by mistake. The stock isn't put back.
  async uncook(householdId: string, dishId: number, userId: string) {
    await this.findDish(householdId, dishId, userId);
    await this.prisma.$transaction([
      this.prisma.cookedRecipe.deleteMany({ where: { plannedMealId: dishId } }),
      this.prisma.plannedMeal.update({ where: { id: dishId }, data: { cookedAt: null } }),
    ]);
  }

  // Adds up the ingredients of these dishes for the portions planned, including
  // those of the recipes inserted in them.
  private async findNeeded(dishes: PlannedRecipe[]) {
    const recipeIds = [...new Set(dishes.flatMap((dish) => dish.recipeId ?? []))];
    const [nodes, measures] = await Promise.all([this.facts.findNodes(recipeIds), this.facts.findMeasures()]);
    const needed = new Map<number, Needed>();
    const withoutIngredients = new Set<string>();

    for (const { recipeId, recipeName, portions } of dishes) {
      const recipe = recipeId === null ? undefined : nodes.get(recipeId);
      if (!recipe) continue;
      const { lines, isListComplete } = collectLines(recipe.id, nodes);
      if (!isListComplete) withoutIngredients.add(recipeName ?? "");
      const scale = (portions ?? recipe.part) / recipe.part;
      for (const { ingredient, unitId, quantity } of lines) {
        const need = needed.get(ingredient.id) ?? { ingredient, amounts: new IngredientAmounts(ingredient, measures) };
        need.amounts.add({ unitId, quantity: quantity * scale });
        needed.set(ingredient.id, need);
      }
    }
    return { needed, withoutIngredients: [...withoutIngredients] };
  }

  private async findDish(householdId: string, id: number, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    const dish = await this.prisma.plannedMeal.findUnique({ where: { id, householdId } });
    if (!dish) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
    return dish;
  }
}
