import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { addDays, daysBetween, formatDay, weekdayOf } from "../utils/dates.js";
import { assertHouseholdMember, lockHousehold } from "../utils/households.js";
import { sortTranslations } from "../utils/languages.js";
import { canViewRecipe, findViewableRecipe, Viewer } from "../utils/viewer.js";
import { AddDishInput, CopyInput, HeadcountInput, MealParams, Range, TypicalWeekInput, UpdateDishInput } from "../validators/planner.schema.js";
import { RecipeFactsService } from "./recipeFacts.service.js";

const dishInclude = {
  recipe: {
    select: {
      id: true, slug: true, images: true, part: true, isPortable: true, isPublished: true, authorId: true,
      preparationTime: true, cookingTime: true, restTime: true,
      translations: { select: { name: true, languageId: true } },
    },
  },
} satisfies Prisma.PlannedMealInclude;

type Dish = Prisma.PlannedMealGetPayload<{ include: typeof dishInclude }>;
type Meal = { date: Date; mealTypeId: number };
type Planner = Viewer & { languageOrder: number[] };

export class PlannerService {
  constructor(private prisma: PrismaClient, private facts: RecipeFactsService) {}

  // Whose plan to show: the user's default household, or else the first one
  // they joined, or else a plan of their own, created the first time.
  async findPlan(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        username: true,
        defaultHouseholdId: true,
        householdMemberships: { where: { household: { personalForId: null } }, orderBy: { joinedAt: "asc" }, select: { householdId: true } },
      },
    });
    const shared = user.householdMemberships.map((membership) => membership.householdId);
    const householdId = shared.find((id) => id === user.defaultHouseholdId) ?? shared[0];
    if (householdId) {
      return { result: { householdId, isPersonal: false } };
    }
    const personal = await this.prisma.household.upsert({
      where: { personalForId: userId },
      create: { name: user.username, personalForId: userId, members: { create: { userId, role: "OWNER", sharesDiet: true } } },
      update: {},
    });
    return { result: { householdId: personal.id, isPersonal: true } };
  }

  async getTypicalWeek(householdId: string, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    const meals = await this.prisma.typicalMeal.findMany({
      where: { householdId },
      select: { weekday: true, mealTypeId: true, atHome: true, toGo: true },
      orderBy: [{ weekday: "asc" }, { mealType: { position: "asc" } }],
    });
    return { result: { isFilled: meals.length > 0, meals } };
  }

  // Replaces the whole typical week. The dishes already planned don't change.
  async setTypicalWeek(householdId: string, { meals }: TypicalWeekInput, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    await this.prisma.$transaction(async (tx) => {
      await lockHousehold(tx, householdId);
      await tx.typicalMeal.deleteMany({ where: { householdId } });
      await tx.typicalMeal.createMany({ data: meals.map((meal) => ({ ...meal, householdId })) });
    });
    return this.getTypicalWeek(householdId, userId);
  }

  async getMeals(householdId: string, { from, to }: Range, viewer: Viewer) {
    await assertHouseholdMember(this.prisma, householdId, viewer.id);
    const inRange = { householdId, date: { gte: from, lte: to } };
    const [mealTypes, typical, changes, dishes, members] = await Promise.all([
      this.prisma.mealType.findMany({
        select: { id: true, code: true, translations: { select: { name: true, languageId: true } } },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      }),
      this.prisma.typicalMeal.findMany({ where: { householdId } }),
      this.prisma.mealHeadcount.findMany({ where: inRange }),
      this.prisma.plannedMeal.findMany({ where: inRange, include: dishInclude, orderBy: { id: "asc" } }),
      this.prisma.householdMember.findMany({
        where: { householdId },
        select: { userId: true, sharesDiet: true, user: { select: { id: true, username: true } } },
        orderBy: { joinedAt: "asc" },
      }),
    ]);

    // Everyone sees their own conflicts, and those of the members who agreed.
    const checked = members.filter((member) => member.sharesDiet || member.userId === viewer.id);
    const recipeIds = [...new Set(dishes.flatMap((dish) => dish.recipeId ?? []))];
    const suitability = await this.facts.getSuitabilities(recipeIds, checked.map((member) => member.userId));
    const warnings = (recipeId: number) =>
      checked.flatMap(({ userId, user }) => {
        const { status, ...reasons } = suitability.get(userId)!.get(recipeId)!;
        const isFine = status === null || status === "SUITABLE";
        return isFine && reasons.dislikedIngredientIds.length === 0 ? [] : [{ user, status, ...reasons }];
      });

    const isAt = (meal: Meal) => (other: Meal) => other.mealTypeId === meal.mealTypeId && other.date.getTime() === meal.date.getTime();
    const mealAt = (date: Date, mealTypeId: number) => {
      const change = changes.find(isAt({ date, mealTypeId }));
      const people = change ?? typical.find((meal) => meal.weekday === weekdayOf(date) && meal.mealTypeId === mealTypeId);
      const mealDishes = dishes.filter(isAt({ date, mealTypeId }));
      return {
        mealTypeId,
        // null: neither the typical week nor this date says.
        atHome: people?.atHome ?? null,
        toGo: people?.toGo ?? null,
        isNeeded: people ? people.atHome + people.toGo > 0 : null,
        // Differs from the typical week, on purpose.
        isChanged: change !== undefined,
        dishes: mealDishes.map((dish) => ({
          ...this.present(dish, viewer),
          warnings: dish.recipeId === null ? [] : warnings(dish.recipeId),
        })),
      };
    };

    const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, index) => addDays(from, index));
    return {
      result: {
        mealTypes,
        days: days.map((date) => ({
          date: formatDay(date),
          weekday: weekdayOf(date),
          meals: mealTypes.map((mealType) => mealAt(date, mealType.id)),
        })),
        // Their diets and allergies are not taken into account in the warnings.
        membersNotSharingDiet: members.filter((member) => !checked.includes(member)).map((member) => member.user),
      },
    };
  }

  // Changes who eats at one meal of one date, without touching the typical week.
  async setHeadcount({ id: householdId, date, mealTypeId }: MealParams, { updatePortions, ...people }: HeadcountInput, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    const portions = people.atHome + people.toGo;
    await this.prisma.$transaction(async (tx) => {
      await tx.mealHeadcount.upsert({
        where: { householdId_date_mealTypeId: { householdId, date, mealTypeId } },
        create: { householdId, date, mealTypeId, ...people },
        update: people,
      });
      if (updatePortions && portions > 0) {
        await tx.plannedMeal.updateMany({
          where: { householdId, date, mealTypeId, cookedAt: null, recipeId: { not: null } },
          data: { portions },
        });
      }
    });
    return { result: { date: formatDay(date), mealTypeId, ...people } };
  }

  // Back to the typical week.
  async resetHeadcount({ id: householdId, date, mealTypeId }: MealParams, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    await this.prisma.mealHeadcount.deleteMany({ where: { householdId, date, mealTypeId } });
  }

  async addDish(householdId: string, { recipeSlug, ...data }: AddDishInput, planner: Planner) {
    await assertHouseholdMember(this.prisma, householdId, planner.id);
    const recipe = recipeSlug ? await this.findRecipe(recipeSlug, planner) : null;
    const portions = data.portions ?? (recipe ? await this.expectedPortions(householdId, data, planner.id) ?? recipe.part : null);
    const dish = await this.prisma.plannedMeal.create({
      data: { ...data, householdId, portions, recipeId: recipe?.id, recipeName: recipe?.name },
      include: dishInclude,
    });
    return { result: this.present(dish, planner) };
  }

  // Also used to move a dish to another day or meal: its portions stay the same.
  async updateDish(householdId: string, id: number, { recipeSlug, ...data }: UpdateDishInput, planner: Planner) {
    const existing = await this.findDish(householdId, id, planner.id);
    const recipe = recipeSlug ? await this.findRecipe(recipeSlug, planner) : null;
    const recipeName = recipe?.name ?? (recipeSlug === null ? null : existing.recipeName);
    const note = data.note === undefined ? existing.note : data.note;
    if (recipeName === null && note === null) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, { message: "A dish needs a recipe or a note" });
    }
    const dish = await this.prisma.plannedMeal.update({
      where: { id },
      data: { ...data, recipeName, recipeId: recipeSlug === undefined ? undefined : recipe?.id ?? null },
      include: dishInclude,
    });
    return { result: this.present(dish, planner) };
  }

  async deleteDish(householdId: string, id: number, userId: string) {
    await this.findDish(householdId, id, userId);
    await this.prisma.plannedMeal.delete({ where: { id } });
  }

  // Copies the dishes, and the changes made to who eats.
  async copy(householdId: string, { from, to, days, replace }: CopyInput, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    const during = (start: Date) => ({ householdId, date: { gte: start, lt: addDays(start, days) } });
    const shift = daysBetween(from, to);

    const copied = await this.prisma.$transaction(async (tx) => {
      await lockHousehold(tx, householdId);
      const dishes = await tx.plannedMeal.findMany({ where: during(from), orderBy: { id: "asc" } });
      const changes = await tx.mealHeadcount.findMany({ where: during(from) });

      const replaced = { ...during(to), cookedAt: null };
      if (replace) {
        await tx.plannedMeal.deleteMany({ where: replaced });
      } else if ((await tx.plannedMeal.count({ where: replaced })) > 0) {
        throw new AppError(ErrorCodes.MEAL_PLAN_NOT_EMPTY);
      }
      await tx.mealHeadcount.deleteMany({ where: during(to) });

      await tx.mealHeadcount.createMany({ data: changes.map((change) => ({ ...change, date: addDays(change.date, shift) })) });
      const { count } = await tx.plannedMeal.createMany({
        data: dishes.map(({ id, cookedAt, createdAt, ...dish }) => ({ ...dish, date: addDays(dish.date, shift) })),
      });
      return count;
    });
    return { copied };
  }

  async setSharing(householdId: string, sharesDiet: boolean, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    await this.prisma.householdMember.update({ where: { householdId_userId: { householdId, userId } }, data: { sharesDiet } });
    return { result: { sharesDiet } };
  }

  // The people expected at this meal, or else the user's usual portions.
  private async expectedPortions(householdId: string, { date, mealTypeId }: Meal, userId: string): Promise<number | null> {
    const people =
      (await this.prisma.mealHeadcount.findUnique({ where: { householdId_date_mealTypeId: { householdId, date, mealTypeId } } })) ??
      (await this.prisma.typicalMeal.findUnique({
        where: { householdId_weekday_mealTypeId: { householdId, weekday: weekdayOf(date), mealTypeId } },
      }));
    if (people && people.atHome + people.toGo > 0) {
      return people.atHome + people.toGo;
    }
    return (await this.prisma.user.findUniqueOrThrow({ where: { id: userId } })).defaultPortions;
  }

  private async findRecipe(slug: string, planner: Planner) {
    const recipe = await findViewableRecipe(this.prisma, slug, planner);
    const translations = await this.prisma.recipeTranslation.findMany({ where: { recipeId: recipe.id } });
    return { ...recipe, name: sortTranslations(translations, planner.languageOrder)[0]?.name ?? slug };
  }

  private async findDish(householdId: string, id: number, userId: string) {
    await assertHouseholdMember(this.prisma, householdId, userId);
    const dish = await this.prisma.plannedMeal.findUnique({ where: { id, householdId } });
    if (!dish) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
    return dish;
  }

  // A member can plan their own draft: the others only see its name.
  private present({ recipe, recipeId, householdId, createdAt, date, ...dish }: Dish, viewer: Viewer) {
    return { ...dish, date: formatDay(date), recipe: recipe && canViewRecipe(recipe, viewer) ? recipe : null };
  }
}
