import { portionsInserted, portionsMade } from "../utils/portions.js";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { Prisma, Recipe } from "../generated/prisma/client.js";
import { IRecipeRepository } from "../interfaces/recipe.repository.interface.js";
import { authorSelect, RecipeWithDetails, StepLink } from "../repositories/recipe.repository.js";
import { RecipeFactsService } from "./recipeFacts.service.js";
import { canViewRecipe, listableRecipesWhere, Viewer } from "../utils/viewer.js";
import { CopyInput, CreateInput, UpdateInput, GetManyInput, GetInput, DeleteInput} from "../validators/recipes.schema.js";

const MAX_STEP_DEPTH = 8;
const WINE_CATEGORY = "wine";

type TextStepInput = Extract<CreateInput["stage"][number], { type: "text" }>;
type ExistingStep = RecipeWithDetails["steps"][number];

type ResolvedStep =
  | {
      type: "text";
      id: number;
      translations: RecipeWithDetails["steps"][number]["translations"];
      timerSeconds: number | null;
      image: string | null;
      // Ids of the lines used, from the `ingredients` of the same recipe.
      ingredientLineIds: number[];
    }
  | {
      type: "recipe";
      recipe: {
        id: number;
        slug: string;
        translations: { name: string; languageId: number }[];
      };
      // How many of its portions are made here, and what its author wrote.
      portions: number;
      portionsWritten: number | null;
      part: number;
      isDivisible: boolean;
      scale: number;
      ingredients: RecipeWithDetails["ingredients"];
      ustensils: RecipeWithDetails["ustensils"];
      steps: ResolvedStep[];
    };

type IngredientLineInput = NonNullable<CreateInput["ingredients"]>[number];
type ExistingLine = RecipeWithDetails["ingredients"][number];

const isTextStep = (step: CreateInput["stage"][number]): step is TextStepInput => step.type === "text";

// `oldLines` holds, for each place in the list, the line that was there before
// the edit: it provides what the request leaves out.
const ingredientLines = (lines: IngredientLineInput[], oldLines = new Map<number, ExistingLine>()) =>
  lines.map((line, position) => {
    const old = oldLines.get(position);
    const substitutes = line.substitutes ?? old?.substitutes ?? [];
    return {
      position,
      ingredientId: line.ingredientId,
      unitId: line.unitId,
      quantity: line.quantity,
      section: line.section,
      isOptional: line.isOptional ?? old?.isOptional,
      note: line.note === undefined ? old?.note : line.note,
      substitutes: {
        create: uniqueBy(substitutes, "ingredientId").map(({ ingredientId, quantity, unitId }) => ({ ingredientId, quantity, unitId })),
      },
    };
  });

// Choosing the same tag, beverage or utensil twice means the same as choosing it once.
function uniqueBy<T, K extends keyof T>(items: T[], key: K): T[] {
  return [...new Map(items.map((item) => [item[key], item])).values()];
}

/** The ingredients of the recipes inserted in these steps. */
const insertedLines = (steps: ResolvedStep[]): RecipeWithDetails["ingredients"] =>
  steps.flatMap((step) => (step.type === "recipe" ? [...step.ingredients, ...insertedLines(step.steps)] : []));

export class RecipesService {
  constructor(private repo: IRecipeRepository, private facts: RecipeFactsService) {}

  async create(data: CreateInput, viewer: Viewer, languageId: number) {
    const existingSlug = await this.repo.findSummary(data.slug);
    if (existingSlug) {
      throw new AppError(ErrorCodes.SLUG_EXIST);
    }

    await this.assertSubRecipesUsable(this.subRecipeIdsOf(data.stage), viewer);
    await this.assertLinksExist(data);
    const links = this.buildStepLinks(data, null);

    const result = await this.repo.create({
      slug: data.slug,
      images: data.images,
      part: data.part,
      difficulty: data.difficulty,
      price: data.price,
      note: data.note,
      preparationTime: data.preparationTime,
      cookingTime: data.cookingTime,
      restTime: data.restTime,
      isPublished: data.isPublished,
      authorId: viewer.id,
      isPortable: data.isPortable,
      isCompleteMeal: data.isCompleteMeal,
      isDivisible: data.isDivisible,
      sourceName: data.sourceName,
      sourceUrl: data.sourceUrl,
      translations: {
        create: {
          name: data.name,
          description: data.description,
          languageId: languageId
        }
      },
      steps: {
        create: data.stage.map((step, index) =>
          step.type === "recipe"
            ? { position: index, subRecipeId: step.recipeId, subRecipePortions: step.portions }
            : {
                position: index,
                timerSeconds: step.timerSeconds,
                image: step.image,
                translations: { create: { text: step.text, languageId } },
              }
        ),
      },
      ingredients: data.ingredients ? { create: ingredientLines(data.ingredients) } : undefined,
      ustensils: data.ustensils ? { create: uniqueBy(data.ustensils, "ustensilId") } : undefined,
      tags: data.tags ? { create: uniqueBy(data.tags, "tagId") } : undefined,
      beverages: data.beverages ? { create: uniqueBy(data.beverages, "beverageId") } : undefined,
    }, links);
    return { result };
  }

  async update(slug: string, data: UpdateInput, viewer: Viewer, languageId: number) {
    const existing = await this.repo.findBySlug(slug);
    if (!existing) {
      throw new AppError(ErrorCodes.RECIPE_NOT_FOUND);
    }

    if (data.slug && data.slug !== slug) {
      const slugTaken = await this.repo.findSummary(data.slug);
      if (slugTaken) {
        throw new AppError(ErrorCodes.SLUG_EXIST);
      }
    }

    if (data.stage) {
      const subRecipeIds = this.subRecipeIdsOf(data.stage);

      if (subRecipeIds.includes(existing.id)) {
        throw new AppError(ErrorCodes.RECIPE_STEP_CYCLE);
      }

      // Recipes already inserted here stay allowed, even if their author has unpublished them since.
      const alreadyUsed = new Set(existing.steps.map((step) => step.subRecipe?.id));
      await this.assertSubRecipesUsable(subRecipeIds, viewer, alreadyUsed);

      if (await this.leadsTo(existing.id, subRecipeIds)) {
        throw new AppError(ErrorCodes.RECIPE_STEP_CYCLE);
      }
    }
    await this.assertLinksExist(data);
    const matches = {
      steps: data.stage ? this.matchTextSteps(data.stage, existing.steps, languageId) : undefined,
      lines: data.ingredients ? this.matchLines(data.ingredients, existing.ingredients) : undefined,
    };
    const links = data.stage || data.ingredients ? this.buildStepLinks(data, { recipe: existing, ...matches }) : undefined;

    const result = await this.repo.update(existing.id, {
      slug: data.slug,
      images: data.images,
      part: data.part,
      difficulty: data.difficulty,
      price: data.price,
      note: data.note,
      preparationTime: data.preparationTime,
      cookingTime: data.cookingTime,
      restTime: data.restTime,
      isPublished: data.isPublished,
      modifiedAt: new Date(),
      isPortable: data.isPortable,
      isCompleteMeal: data.isCompleteMeal,
      isDivisible: data.isDivisible,
      sourceName: data.sourceName,
      sourceUrl: data.sourceUrl,
      translations: (data.name !== undefined || data.description !== undefined) ? {
        upsert: {
          where: { recipeId_languageId: { recipeId: existing.id, languageId } },
          create: { name: data.name ?? existing.translations[0]?.name ?? "", description: data.description, languageId },
          update: { name: data.name, description: data.description },
        }
      } : undefined,
      steps: data.stage ? {
        deleteMany: {},
        create: this.buildUpdatedSteps(data.stage, matches.steps!, existing.steps, languageId),
      } : undefined,
      ingredients: data.ingredients ? { deleteMany: {}, create: ingredientLines(data.ingredients, matches.lines) } : undefined,
      ustensils: data.ustensils ? { deleteMany: {}, create: uniqueBy(data.ustensils, "ustensilId") } : undefined,
      tags: data.tags ? { deleteMany: {}, create: uniqueBy(data.tags, "tagId") } : undefined,
      beverages: data.beverages ? { deleteMany: {}, create: uniqueBy(data.beverages, "beverageId") } : undefined,
    }, links);
    return { result };
  }

  // Makes the viewer's own version of a recipe, as a draft they can then edit.
  async copy(slug: string, data: CopyInput, viewer: Viewer, languageId: number) {
    const original = await this.repo.findBySlug(slug);
    if (!original || !canViewRecipe(original, viewer)) {
      throw new AppError(ErrorCodes.RECIPE_NOT_FOUND);
    }
    // An inserted draft belongs to someone else: it would vanish from the copy.
    if (original.steps.some((step) => step.subRecipe && !canViewRecipe(step.subRecipe, viewer))) {
      throw new AppError(ErrorCodes.RECIPE_NOT_COPYABLE, { message: "This recipe includes a private recipe" });
    }
    if (data.slug && (await this.repo.findSummary(data.slug))) {
      throw new AppError(ErrorCodes.SLUG_EXIST);
    }

    const translations = original.translations.map(({ name, description, languageId }) => ({ name, description, languageId }));
    if (data.name) {
      const mine = translations.find((translation) => translation.languageId === languageId);
      if (mine) mine.name = data.name;
      else translations.push({ name: data.name, description: null, languageId });
    }

    const result = await this.repo.create({
      slug: data.slug ?? (await this.findFreeSlug(`${slug}-copy`)),
      images: original.images,
      part: original.part,
      difficulty: original.difficulty,
      price: original.price,
      preparationTime: original.preparationTime,
      cookingTime: original.cookingTime,
      restTime: original.restTime,
      isPortable: original.isPortable,
      isCompleteMeal: original.isCompleteMeal,
      isDivisible: original.isDivisible,
      sourceName: original.sourceName,
      sourceUrl: original.sourceUrl,
      isPublished: false,
      authorId: viewer.id,
      copiedFromId: original.id,
      translations: { create: translations },
      steps: {
        create: original.steps.map((step, position) => ({
          position,
          subRecipeId: step.subRecipeId,
          subRecipePortions: step.subRecipePortions,
          timerSeconds: step.timerSeconds,
          image: step.image,
          translations: { create: step.translations.map(({ text, languageId }) => ({ text, languageId })) },
        })),
      },
      ingredients: { create: ingredientLines(original.ingredients.map(({ id, substitutes, ...line }) => ({ ...line, substitutes }))) },
      ustensils: { create: original.ustensils.map(({ ustensilId }) => ({ ustensilId })) },
      tags: { create: original.tags.map(({ tagId }) => ({ tagId })) },
      beverages: { create: original.beverages.map(({ beverageId }) => ({ beverageId })) },
    }, this.linksOf(original));
    return { result };
  }

  private async findFreeSlug(base: string): Promise<string> {
    let slug = base;
    for (let number = 2; await this.repo.findSummary(slug); number++) {
      slug = `${base}-${number}`;
    }
    return slug;
  }

  private async assertLinksExist(data: UpdateInput) {
    const substitutes = data.ingredients?.flatMap((line) => line.substitutes ?? []) ?? [];
    const missing = await this.repo.findMissingLinks({
      ingredients: [...(data.ingredients ?? []), ...substitutes].map((line) => line.ingredientId),
      units: [...(data.ingredients ?? []), ...substitutes].flatMap((line) => line.unitId ?? []),
      ustensils: data.ustensils?.map((item) => item.ustensilId) ?? [],
      tags: data.tags?.map((item) => item.tagId) ?? [],
      beverages: data.beverages?.map((item) => item.beverageId) ?? [],
    });
    if (Object.keys(missing).length > 0) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND, { missing });
    }
  }

  private subRecipeIdsOf(stage: CreateInput["stage"]): number[] {
    return [...new Set(stage.filter((step) => step.type === "recipe").map((step) => step.recipeId))];
  }

  // Someone else's draft is reported exactly like a recipe that doesn't exist.
  private async assertSubRecipesUsable(ids: number[], viewer: Viewer, alreadyUsed = new Set<number | undefined>()) {
    if (ids.length === 0) {
      return;
    }
    const found = await this.repo.findMany({ where: { id: { in: ids } } });
    const usable = found.filter((recipe) => alreadyUsed.has(recipe.id) || canViewRecipe(recipe, viewer));
    if (usable.length !== ids.length) {
      throw new AppError(ErrorCodes.RECIPE_NOT_FOUND);
    }
  }

  // Saving replaces every step row, so the texts written in other languages are
  // carried over to the step they belong to.
  private buildUpdatedSteps(stage: CreateInput["stage"], matches: Map<number, ExistingStep>, oldSteps: ExistingStep[], languageId: number) {
    return stage.map((step, position) => {
      if (step.type === "recipe") {
        const old = oldSteps.find((other) => other.subRecipeId === step.recipeId);
        return { position, subRecipeId: step.recipeId, subRecipePortions: step.portions === undefined ? old?.subRecipePortions : step.portions };
      }
      const old = matches.get(position);
      const otherLanguages = (old?.translations ?? [])
        .filter((translation) => translation.languageId !== languageId)
        .map((translation) => ({ text: translation.text, languageId: translation.languageId }));
      return {
        position,
        timerSeconds: step.timerSeconds === undefined ? old?.timerSeconds : step.timerSeconds,
        image: step.image === undefined ? old?.image : step.image,
        translations: { create: [{ text: step.text, languageId }, ...otherLanguages] },
      };
    });
  }

  // Finds which existing line each submitted line corresponds to: by its id,
  // then the same ingredient in the same section, then the same ingredient.
  private matchLines(lines: IngredientLineInput[], oldLines: ExistingLine[]) {
    const available = new Map(oldLines.map((line) => [line.id, line]));
    const matches = new Map<number, ExistingLine>();
    const matchBy = (find: (line: IngredientLineInput) => ExistingLine | undefined) => {
      lines.forEach((line, position) => {
        const match = matches.has(position) ? undefined : find(line);
        if (match) {
          matches.set(position, match);
          available.delete(match.id);
        }
      });
    };

    matchBy((line) => {
      if (line.id === undefined) return undefined;
      const match = available.get(line.id);
      if (!match) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, { message: `Ingredient line ${line.id} is not part of this recipe, or is used twice` });
      }
      return match;
    });
    const sameIngredient = (line: IngredientLineInput) => [...available.values()].filter((old) => old.ingredientId === line.ingredientId);
    matchBy((line) => sameIngredient(line).find((old) => old.section === (line.section ?? null)));
    matchBy((line) => sameIngredient(line)[0]);
    return matches;
  }

  private linksOf(recipe: RecipeWithDetails): StepLink[] {
    const places = new Map(recipe.ingredients.map((line, place) => [line.id, place]));
    return recipe.steps.flatMap((step, place) => step.ingredients.map(({ lineId }) => ({ step: place, line: places.get(lineId)! })));
  }

  // The lines each step uses once the recipe is saved: those the request gives,
  // or else those it used before, followed to their new place.
  private buildStepLinks(
    data: UpdateInput,
    before: { recipe: RecipeWithDetails; steps?: Map<number, ExistingStep>; lines?: Map<number, ExistingLine> } | null
  ): StepLink[] {
    const lineCount = (data.ingredients ?? before?.recipe.ingredients ?? []).length;
    const newPlaces = new Map(
      before?.lines
        ? [...before.lines].map(([place, old]) => [old.id, place])
        : data.ingredients ? [] : before?.recipe.ingredients.map((line, place) => [line.id, place])
    );
    const keptLinks = (step: number, old: ExistingStep | undefined) =>
      (old?.ingredients ?? []).flatMap(({ lineId }) => {
        const line = newPlaces.get(lineId);
        return line === undefined ? [] : [{ step, line }];
      });

    if (!data.stage) {
      return before!.recipe.steps.flatMap((step, place) => keptLinks(place, step));
    }
    return data.stage.flatMap((step, place) => {
      if (!isTextStep(step)) return [];
      if (!step.ingredientLines) return keptLinks(place, before?.steps?.get(place));
      const unknown = step.ingredientLines.find((line) => line >= lineCount);
      if (unknown !== undefined) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, { message: `Step ${place + 1} uses ingredient line ${unknown}, which doesn't exist (the first one is 0)` });
      }
      return step.ingredientLines.map((line) => ({ step: place, line }));
    });
  }

  // Finds which existing step each submitted text step corresponds to, from the
  // surest clue to the weakest: its id, then the same text (the step was moved),
  // then the same position if no step was added or removed (the text was reworded,
  // or is being translated). Each existing step is matched at most once.
  private matchTextSteps(stage: CreateInput["stage"], oldSteps: ExistingStep[], languageId: number) {
    const available = new Map(oldSteps.filter((step) => !step.subRecipe).map((step) => [step.id, step]));
    const matches = new Map<number, ExistingStep>();
    const textSteps = stage.flatMap((step, position) => (step.type === "text" ? [{ step, position }] : []));

    const matchBy = (find: (step: TextStepInput, position: number) => ExistingStep | undefined) => {
      for (const { step, position } of textSteps) {
        if (matches.has(position)) continue;
        const match = find(step, position);
        if (match) {
          matches.set(position, match);
          available.delete(match.id);
        }
      }
    };

    matchBy((step) => {
      if (step.id === undefined) return undefined;
      const match = available.get(step.id);
      if (!match) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, { message: `Step ${step.id} is not a text step of this recipe, or is used twice` });
      }
      return match;
    });
    matchBy((step) =>
      [...available.values()].find((old) =>
        old.translations.some((translation) => translation.languageId === languageId && translation.text === step.text)
      )
    );
    if (stage.length === oldSteps.length) {
      matchBy((_step, position) => {
        const old = oldSteps[position];
        return old && available.get(old.id);
      });
    }

    return matches;
  }

  // Whether any of these recipes contains targetId, directly or through its own
  // sub-recipes: inserting it into targetId would then close a loop. Used when
  // editing, since other recipes may already reference the edited one.
  private async leadsTo(targetId: number, recipeIds: number[]): Promise<boolean> {
    const visited = new Set<number>();
    let level = recipeIds;
    while (level.length > 0) {
      if (level.includes(targetId)) {
        return true;
      }
      level.forEach((id) => visited.add(id));
      level = (await this.repo.findSubRecipeIds(level)).filter((id) => !visited.has(id));
    }
    return false;
  }

  async getMany(query: GetManyInput, viewer: Viewer) {
    const { page, limit, sortBy, sortOrder } = query;
    const skip = (page - 1) * limit;
    const where = await this.buildFilters(query, viewer);
    const [result, total] = await Promise.all([
      this.repo.findMany({
          where,
          orderBy: [this.buildOrder(sortBy, sortOrder), { id: "desc" }],
          skip,
          take: limit,
          include: { translations: true, author: { select: authorSelect }, favorites: { where: { userId: viewer.id } } },
        }),
      this.repo.count({ where }),
    ]);
    const ids = result.map((recipe) => recipe.id);
    const [ratings, facts] = await Promise.all([this.repo.findRatings(ids), this.facts.getFacts(ids, viewer.id)]);
    const data = (result as Array<Recipe & { favorites?: unknown[] }>).map(({ favorites, ...recipe }) => ({
      ...recipe,
      isFavorited: Array.isArray(favorites) && favorites.length > 0,
      ...this.ratingFields(ratings.get(recipe.id)),
      ...facts.get(recipe.id),
    }));
    return {
    data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private async buildFilters(query: GetManyInput, viewer: Viewer): Promise<Prisma.RecipeWhereInput> {
    const conditions: Prisma.RecipeWhereInput[] = [listableRecipesWhere(viewer)];
    if (query.authorId) conditions.push({ authorId: query.authorId });
    if (query.favoritedByMe) conditions.push({ favorites: { some: { userId: viewer.id } } });
    if (query.difficulty) conditions.push({ difficulty: query.difficulty });
    if (query.maxPrice !== undefined) conditions.push({ price: { lte: query.maxPrice } });
    for (const tagId of query.tagIds ?? []) conditions.push({ tags: { some: { tagId } } });
    for (const ingredientId of query.ingredientIds ?? []) conditions.push({ ingredients: { some: { ingredientId } } });
    if (query.availableInHousehold) {
      // Checking membership here means other people's kitchens match nothing.
      const household = { id: query.availableInHousehold, members: { some: { userId: viewer.id } } };
      conditions.push({ ingredients: { some: {}, every: { ingredient: { households: { some: { household } } } } } });
    }
    if (query.makeableInHousehold) {
      conditions.push(await this.repo.findMakeableIn(query.makeableInHousehold, viewer.id));
    }
    if (query.isPortable !== undefined) conditions.push(query.isPortable ? { isPortable: true } : { OR: [{ isPortable: false }, { isPortable: null }] });
    if (query.isCompleteMeal !== undefined) conditions.push({ isCompleteMeal: query.isCompleteMeal });
    if (query.cookedByMe) conditions.push({ cooked: { some: { userId: viewer.id } } });
    if (query.collectionId) conditions.push({ collections: { some: { collectionId: query.collectionId, collection: { userId: viewer.id } } } });
    if (query.diets || query.withoutAllergens) {
      conditions.push(await this.facts.respects({ diets: query.diets ?? [], allergies: query.withoutAllergens ?? [] }));
    }
    if (query.inSeason) conditions.push(await this.facts.inSeason(query.inSeason));
    if (query.suitableForMe) {
      conditions.push(await this.facts.suits(viewer.id));
    } else if (query.suitableForMe === undefined && !query.favoritedByMe && !query.collectionId && !query.cookedByMe) {
      // What someone has saved or cooked stays in their lists, flagged.
      conditions.push(await this.facts.hidesUnsuitable(viewer.id));
    }
    if (query.search?.trim()) conditions.push({ id: { in: await this.repo.findIdsByName(query.search) } });
    if (query.maxTime !== undefined) conditions.push({ id: { in: await this.repo.findIdsByMaxTime(query.maxTime) } });
    return { AND: conditions };
  }

  // Recipes without the sorted value (no price, no time...) always come last.
  private buildOrder(sortBy: GetManyInput["sortBy"], sortOrder: GetManyInput["sortOrder"]): Prisma.RecipeOrderByWithRelationInput {
    if (!sortBy) return { createdAt: "desc" };
    return sortBy === "createdAt" ? { createdAt: sortOrder } : { [sortBy]: { sort: sortOrder, nulls: "last" } };
  }

  // `note` is the author's own rating; these two come from the reviews.
  private ratingFields(rating?: { average: number; count: number }) {
    return {
      averageRating: rating ? Math.round(rating.average * 10) / 10 : null,
      reviewCount: rating?.count ?? 0,
    };
  }

  // With `portions`, every quantity is the one to use for that many. More are
  // made when the recipe can't be divided: `portions` in the answer says it.
  async get(data: GetInput & { portions?: number }, viewer: Viewer) {
    const result = await this.repo.findBySlug(data.slug);
    if (!result || !canViewRecipe(result, viewer)) {
      throw new AppError(ErrorCodes.RECIPE_NOT_FOUND);
    }
    const isFavorited = Boolean(await this.repo.findFavorite(viewer.id, result.id));
    const rating = this.ratingFields((await this.repo.findRatings([result.id])).get(result.id));
    const subRecipes = await this.loadSubRecipes(result);
    const portions = portionsMade(result, data.portions ?? result.part);
    const steps = this.resolveSteps(result, subRecipes, viewer, portions, 0, new Set([result.id]));
    const ingredients = this.scaleIngredients(result.ingredients, result.part > 0 ? portions / result.part : 1);
    const totals = await this.sumIngredients([...ingredients, ...insertedLines(steps)]);
    const facts = (await this.facts.getFacts([result.id], viewer.id)).get(result.id);
    const personalUse = await this.repo.findPersonalUse(viewer.id, result.id);
    const origin = result.copiedFromId === null ? null : await this.repo.findOrigin(result.copiedFromId);
    const copiedFrom = origin && canViewRecipe(origin, viewer) ? origin : null;
    // For the versions of the app that only know wines: to be removed once it
    // shows `beverages`.
    const wines = result.beverages
      .filter(({ beverage }) => beverage.category.code === WINE_CATEGORY)
      .map(({ beverage }) => ({ recipeId: result.id, wineId: beverage.id, wine: beverage }));
    return { result: { ...result, portions, ingredients, totals, wines, isFavorited, ...rating, ...facts, ...personalUse, copiedFrom, steps } };
  }

  async toggleFavorite(slug: string, viewer: Viewer) {
    const recipe = await this.findViewable(slug, viewer);
    const existing = await this.repo.findFavorite(viewer.id, recipe.id);
    return this.setFavorite(slug, viewer, !existing);
  }

  // Unlike toggling, this can be repeated safely, e.g. after a network error.
  async setFavorite(slug: string, viewer: Viewer, isFavorited: boolean) {
    const recipe = await this.findViewable(slug, viewer);
    if (isFavorited) {
      await this.repo.addFavorite(viewer.id, recipe.id);
    } else {
      await this.repo.removeFavorite(viewer.id, recipe.id);
    }
    return { isFavorited };
  }

  private async findViewable(slug: string, viewer: Viewer): Promise<Recipe> {
    const recipe = await this.repo.findSummary(slug);
    if (!recipe || !canViewRecipe(recipe, viewer)) {
      throw new AppError(ErrorCodes.RECIPE_NOT_FOUND);
    }
    return recipe;
  }

  async delete(data: DeleteInput) {
    const existing = await this.repo.findSummary(data.slug);
    if (!existing) {
      throw new AppError(ErrorCodes.RECIPE_NOT_FOUND);
    }
    const usedInRecipes = await this.repo.countUsagesAsStep(existing.id);
    if (usedInRecipes > 0) {
      throw new AppError(ErrorCodes.RECIPE_IN_USE, { usedInRecipes });
    }
    const result = await this.repo.delete({
      slug: data.slug
    });
    return { result };
  }

  // Loads every recipe nested in this one, one query per level of nesting.
  private async loadSubRecipes(root: RecipeWithDetails) {
    const loaded = new Map([[root.id, root]]);
    let level = [root];
    for (let depth = 0; depth < MAX_STEP_DEPTH && level.length > 0; depth++) {
      const ids = level.flatMap((recipe) => recipe.steps.flatMap((step) => step.subRecipe?.id ?? []));
      const missing = [...new Set(ids)].filter((id) => !loaded.has(id));
      level = missing.length > 0 ? await this.repo.findManyWithDetails(missing) : [];
      level.forEach((recipe) => loaded.set(recipe.id, recipe));
    }
    return loaded;
  }

  // Sub-recipe steps only carry a shallow reference (repo.recipeDetailInclude);
  // each one is expanded here from the recipes loaded above, scaling every
  // ingredient to the `made` portions of its parent along the way.
  private resolveSteps(
    parent: RecipeWithDetails,
    subRecipes: Map<number, RecipeWithDetails>,
    viewer: Viewer,
    made: number,
    depth: number,
    visited: Set<number>
  ): ResolvedStep[] {
    const resolved: ResolvedStep[] = [];

    for (const step of parent.steps) {
      if (!step.subRecipe) {
        resolved.push({
          type: "text",
          id: step.id,
          translations: step.translations,
          timerSeconds: step.timerSeconds,
          image: step.image,
          ingredientLineIds: step.ingredients.map((item) => item.lineId),
        });
        continue;
      }

      if (depth >= MAX_STEP_DEPTH || visited.has(step.subRecipe.id)) {
        continue;
      }

      // An author who inserts their own draft chose to show it as part of this
      // recipe. Anyone else's draft stays hidden, e.g. if unpublished later on.
      if (step.subRecipe.authorId !== parent.authorId && !canViewRecipe(step.subRecipe, viewer)) {
        continue;
      }

      const subRecipe = subRecipes.get(step.subRecipe.id);
      if (!subRecipe) {
        continue;
      }

      const portions = portionsMade(subRecipe, portionsInserted(parent.part, made, step.subRecipePortions));
      const scale = subRecipe.part > 0 ? portions / subRecipe.part : 1;
      const nextVisited = new Set(visited);
      nextVisited.add(subRecipe.id);

      resolved.push({
        type: "recipe",
        recipe: {
          id: subRecipe.id,
          slug: subRecipe.slug,
          translations: subRecipe.translations.map((t) => ({ name: t.name, languageId: t.languageId })),
        },
        portions,
        portionsWritten: step.subRecipePortions,
        part: subRecipe.part,
        isDivisible: subRecipe.isDivisible,
        scale,
        ingredients: this.scaleIngredients(subRecipe.ingredients, scale),
        ustensils: subRecipe.ustensils,
        steps: this.resolveSteps(subRecipe, subRecipes, viewer, portions, depth + 1, nextVisited),
      });
    }

    return resolved;
  }

  // Each ingredient once, whatever the number of steps that use it.
  private async sumIngredients(all: RecipeWithDetails["ingredients"]) {
    return (await this.facts.sumLines(all)).map(({ lines, amounts }) => {
      const substitutes = lines.flatMap((line) => line.substitutes).map(({ ingredientId, ingredient }) => ({ ingredientId, ingredient }));
      return {
        ingredientId: lines[0]!.ingredientId,
        ingredient: lines[0]!.ingredient,
        amounts: amounts.map(({ unitId, quantity }) => ({
          unitId,
          unit: lines.find((line) => line.unitId === unitId)!.unit,
          quantity: Math.round(quantity * 100) / 100,
        })),
        isOptional: lines.every((line) => line.isOptional),
        notes: [...new Set(lines.flatMap((line) => line.note ?? []))],
        substitutes: uniqueBy(substitutes, "ingredientId"),
      };
    });
  }

  private scaleIngredients(ingredients: RecipeWithDetails["ingredients"], scale: number) {
    if (scale === 1) return ingredients;
    const scaled = (quantity: number) => Math.round(quantity * scale * 100) / 100;
    return ingredients.map((item) => ({
      ...item,
      quantity: scaled(item.quantity),
      substitutes: item.substitutes.map((other) => ({ ...other, quantity: other.quantity && scaled(other.quantity) })),
    }));
  }
}
