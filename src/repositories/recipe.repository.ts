import { PrismaClient, Prisma, Recipe } from "../generated/prisma/client.js";
import { makeableInHousehold } from "../utils/households.js";
import { escapeLike, normalizeText } from "../utils/text.js";
import { IRecipeRepository } from "../interfaces/recipe.repository.interface.js";

const subRecipeReferenceSelect = {
  id: true,
  slug: true,
  part: true,
  isDivisible: true,
  isPublished: true,
  authorId: true,
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.RecipeSelect;

// What everyone may know about someone who published a recipe.
export const authorSelect = { id: true, username: true, avatar: true } satisfies Prisma.UserSelect;

export const recipeDetailInclude = {
  translations: true,
  author: { select: authorSelect },
  steps: {
    orderBy: { position: "asc" },
    include: {
      translations: true,
      ingredients: { select: { lineId: true }, orderBy: { line: { position: "asc" } } },
      subRecipe: { select: subRecipeReferenceSelect },
    },
  },
  ingredients: {
    orderBy: { position: "asc" },
    include: {
      ingredient: { include: { translations: true } },
      unit: { include: { translations: true } },
      substitutes: {
        orderBy: { ingredientId: "asc" },
        include: {
          ingredient: { include: { translations: true } },
          unit: { include: { translations: true } },
        },
      },
    },
  },
  ustensils: { include: { ustensil: { include: { translations: true } } } },
  tags: { include: { tag: { include: { translations: true } } } },
  beverages: {
    orderBy: { beverageId: "asc" },
    include: { beverage: { include: { translations: true, category: { include: { translations: true } } } } },
  },
} satisfies Prisma.RecipeInclude;

export type RecipeWithDetails = Prisma.RecipeGetPayload<{ include: typeof recipeDetailInclude }>;

export type RecipeLinks = Record<"ingredients" | "units" | "ustensils" | "tags" | "beverages", number[]>;

// Which ingredient lines a step uses, both given by their place in the recipe.
export type StepLink = { step: number; line: number };

export class RecipeRepository implements IRecipeRepository {
  constructor(private prisma: PrismaClient) {}

  findBySlug(slug: string): Promise<RecipeWithDetails | null> {
    return this.prisma.recipe.findUnique({
      where: { slug },
      include: recipeDetailInclude,
    });
  }

  findManyWithDetails(ids: number[]): Promise<RecipeWithDetails[]> {
    return this.prisma.recipe.findMany({
      where: { id: { in: ids } },
      include: recipeDetailInclude,
    });
  }

  findSummary(slug: string): Promise<Recipe | null> {
    return this.prisma.recipe.findUnique({ where: { slug } });
  }

  // The recipes inserted as steps in any of these recipes (one level down).
  async findSubRecipeIds(recipeIds: number[]): Promise<number[]> {
    const steps = await this.prisma.recipeStep.findMany({
      where: { recipeId: { in: recipeIds }, subRecipeId: { not: null } },
      select: { subRecipeId: true },
      distinct: ["subRecipeId"],
    });
    return steps.map((step) => step.subRecipeId!);
  }

  // Searches names in every language, ignoring case and accents. The SQL
  // mirrors normalizeText(), which prepares the searched text.
  async findIdsByName(search: string): Promise<number[]> {
    const pattern = `%${escapeLike(normalizeText(search))}%`;
    const rows = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT DISTINCT recipe_id AS id
      FROM recipes_translations
      WHERE translate(
        replace(replace(replace(replace(lower(normalize(name, NFC)), 'œ', 'oe'), 'Œ', 'oe'), 'æ', 'ae'), 'Æ', 'ae'),
        'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ',
        'aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuyy'
      ) LIKE ${pattern}`;
    return rows.map((row) => row.id);
  }

  async findIdsByMaxTime(minutes: number): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT id FROM recipes
      WHERE COALESCE(preparation_time, 0) + COALESCE(cooking_time, 0) + COALESCE(rest_time, 0) <= ${minutes}`;
    return rows.map((row) => row.id);
  }

  // Other people's kitchens match nothing.
  async findMakeableIn(householdId: string, userId: string): Promise<Prisma.RecipeWhereInput> {
    const member = await this.prisma.householdMember.findUnique({ where: { householdId_userId: { householdId, userId } } });
    return member ? makeableInHousehold(this.prisma, householdId) : { id: { in: [] } };
  }

  // Average review and number of reviews for each recipe that has any.
  async findRatings(recipeIds: number[]): Promise<Map<number, { average: number; count: number }>> {
    const groups = await this.prisma.review.groupBy({
      by: ["recipeId"],
      where: { recipeId: { in: recipeIds } },
      _avg: { note: true },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.recipeId, { average: group._avg.note ?? 0, count: group._count._all }]));
  }

  // Among the items a recipe wants to link to, those that don't exist.
  async findMissingLinks(links: RecipeLinks): Promise<Partial<RecipeLinks>> {
    const existing = async (ids: number[], find: (where: { id: { in: number[] } }) => Promise<{ id: number }[]>) =>
      ids.length === 0 ? [] : (await find({ id: { in: ids } })).map((item) => item.id);
    const select = { id: true };
    const found: RecipeLinks = {
      ingredients: await existing(links.ingredients, (where) => this.prisma.ingredient.findMany({ where, select })),
      units: await existing(links.units, (where) => this.prisma.unit.findMany({ where, select })),
      ustensils: await existing(links.ustensils, (where) => this.prisma.ustensil.findMany({ where, select })),
      tags: await existing(links.tags, (where) => this.prisma.tag.findMany({ where, select })),
      beverages: await existing(links.beverages, (where) => this.prisma.beverage.findMany({ where, select })),
    };
    return Object.fromEntries(
      (Object.keys(links) as (keyof RecipeLinks)[])
        .map((kind) => [kind, links[kind].filter((id) => !found[kind].includes(id))] as const)
        .filter(([, missing]) => missing.length > 0)
    );
  }

  async create(data: Prisma.RecipeCreateInput | Prisma.RecipeUncheckedCreateInput, links: StepLink[]): Promise<Recipe> {
    return this.prisma.$transaction(async (tx) => {
      const recipe = await tx.recipe.create({ data, include: {
        translations: true,
        steps: { include: { translations: true, subRecipe: { select: subRecipeReferenceSelect } } },
        ingredients: { orderBy: { position: "asc" }, include: { ingredient: true, unit: true } },
        ustensils: { include: { ustensil: true } },
        tags: { include: { tag: true } },
        beverages: { include: { beverage: true } },
      } });
      await this.saveStepLinks(tx, recipe.id, links);
      return recipe;
    });
  }

  // `links` is only given when the steps or the ingredient lines are replaced:
  // the old links have disappeared with them.
  update(id: number, data: Prisma.RecipeUpdateInput, links?: StepLink[]): Promise<RecipeWithDetails> {
    return this.prisma.$transaction(async (tx) => {
      await tx.recipe.update({ where: { id }, data });
      if (links) await this.saveStepLinks(tx, id, links);
      return tx.recipe.findUniqueOrThrow({ where: { id }, include: recipeDetailInclude });
    });
  }

  private async saveStepLinks(tx: Prisma.TransactionClient, recipeId: number, links: StepLink[]) {
    if (links.length === 0) return;
    const args = { where: { recipeId }, select: { id: true }, orderBy: { position: "asc" } } as const;
    const steps = await tx.recipeStep.findMany(args);
    const lines = await tx.recipeIngredient.findMany(args);
    await tx.recipeStepIngredient.createMany({
      data: links.map(({ step, line }) => ({ stepId: steps[step]!.id, lineId: lines[line]!.id })),
      skipDuplicates: true,
    });
  }

  // The recipe this one was copied from.
  async findOrigin(copiedFromId: number) {
    return this.prisma.recipe.findUnique({
      where: { id: copiedFromId },
      select: {
        id: true, slug: true, isPublished: true, authorId: true,
        author: { select: authorSelect },
        translations: { select: { name: true, languageId: true } },
      },
    });
  }

  // How this user has used a recipe: when they cooked it, where they filed it.
  async findPersonalUse(userId: string, recipeId: number) {
    const cooked = await this.prisma.cookedRecipe.aggregate({ where: { userId, recipeId }, _count: { _all: true }, _max: { cookedAt: true } });
    const collections = await this.prisma.collectionRecipe.findMany({ where: { recipeId, collection: { userId } }, select: { collectionId: true } });
    return {
      timesCooked: cooked._count._all,
      lastCookedAt: cooked._max.cookedAt,
      collectionIds: collections.map((item) => item.collectionId),
    };
  }

  findMany(args: Prisma.RecipeFindManyArgs): Promise<Recipe[]> {
    return this.prisma.recipe.findMany(args);
  }

  count(args: Prisma.RecipeCountArgs): Promise<number> {
    return this.prisma.recipe.count(args);
  }

  // How many other recipes insert this one as a step.
  countUsagesAsStep(recipeId: number): Promise<number> {
    return this.prisma.recipe.count({ where: { steps: { some: { subRecipeId: recipeId } } } });
  }

  delete(where: Prisma.RecipeWhereUniqueInput): Promise<Recipe> {
    return this.prisma.recipe.delete({ where });
  }

  findFavorite(userId: string, recipeId: number) {
    return this.prisma.favorite.findUnique({
      where: { userId_recipeId: { userId, recipeId } },
    });
  }

  async addFavorite(userId: string, recipeId: number): Promise<void> {
    await this.prisma.favorite.upsert({
      where: { userId_recipeId: { userId, recipeId } },
      create: { userId, recipeId },
      update: {},
    });
  }

  async removeFavorite(userId: string, recipeId: number): Promise<void> {
    await this.prisma.favorite.deleteMany({ where: { userId, recipeId } });
  }
}
