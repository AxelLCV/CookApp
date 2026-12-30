import { Prisma, Recipe, Favorite } from "../generated/prisma/client.js";
import type { RecipeLinks, RecipeRepository, RecipeWithDetails, StepLink } from "../repositories/recipe.repository.js";
export interface IRecipeRepository {
  findBySlug(slug: string): Promise<RecipeWithDetails | null>;
  findManyWithDetails(ids: number[]): Promise<RecipeWithDetails[]>;
  findSummary(slug: string): Promise<Recipe | null>;
  findSubRecipeIds(recipeIds: number[]): Promise<number[]>;
  findIdsByName(search: string): Promise<number[]>;
  findMakeableIn(householdId: string, userId: string): Promise<Prisma.RecipeWhereInput>;
  findIdsByMaxTime(minutes: number): Promise<number[]>;
  findRatings(recipeIds: number[]): Promise<Map<number, { average: number; count: number }>>;
  findMissingLinks(links: RecipeLinks): Promise<Partial<RecipeLinks>>;
  create(data: Prisma.RecipeCreateInput | Prisma.RecipeUncheckedCreateInput, links: StepLink[]): Promise<Recipe>;
  update(id: number, data: Prisma.RecipeUpdateInput, links?: StepLink[]): Promise<RecipeWithDetails>;
  findMany(args: Prisma.RecipeFindManyArgs): Promise<Recipe[]>;
  count(args: Prisma.RecipeCountArgs): Promise<number>;
  countUsagesAsStep(recipeId: number): Promise<number>;
  findOrigin: RecipeRepository["findOrigin"];
  findPersonalUse: RecipeRepository["findPersonalUse"];
  delete(where: Prisma.RecipeWhereUniqueInput): Promise<Recipe>;
  findFavorite(userId: string, recipeId: number): Promise<Favorite | null>;
  addFavorite(userId: string, recipeId: number): Promise<void>;
  removeFavorite(userId: string, recipeId: number): Promise<void>;
}
