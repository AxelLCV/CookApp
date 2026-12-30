import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { Prisma, PrismaClient, Recipe } from "../generated/prisma/client.js";

// The person making the request, as far as "may they see this recipe?" goes.
export type Viewer = { id: string; roles?: string[] };

type RecipeVisibility = { isPublished: boolean; authorId: string | null };

// A draft (isPublished = false) is only visible to its author and to admins.
export function canViewRecipe(recipe: RecipeVisibility, viewer: Viewer): boolean {
  return recipe.isPublished || recipe.authorId === viewer.id || Boolean(viewer.roles?.includes("ADMIN"));
}

// Same idea for lists, except that admins don't get everyone's drafts mixed
// into their list: they can still open one directly by its slug.
export function listableRecipesWhere(viewer: Viewer): Prisma.RecipeWhereInput {
  return { OR: [{ isPublished: true }, { authorId: viewer.id }] };
}

// A recipe this person can't see is reported exactly like one that doesn't exist.
export async function findViewableRecipe(prisma: PrismaClient, slug: string, viewer: Viewer): Promise<Recipe> {
  const recipe = await prisma.recipe.findUnique({ where: { slug } });
  if (!recipe || !canViewRecipe(recipe, viewer)) {
    throw new AppError(ErrorCodes.RECIPE_NOT_FOUND);
  }
  return recipe;
}
