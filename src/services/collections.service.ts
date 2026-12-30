import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { PrismaClient } from "../generated/prisma/client.js";
import { escapeLike } from "../utils/text.js";
import { findViewableRecipe, listableRecipesWhere, Viewer } from "../utils/viewer.js";

const COVER_COUNT = 4;

// Private to each user: every query is limited to their own collections.
// The recipes themselves are listed by GET /recipes?collectionId=...
export class CollectionsService {
  constructor(private prisma: PrismaClient) {}

  async getMine(viewer: Viewer) {
    const visible = { recipe: listableRecipesWhere(viewer) };
    const collections = await this.prisma.collection.findMany({
      where: { userId: viewer.id },
      select: {
        id: true,
        name: true,
        createdAt: true,
        _count: { select: { recipes: { where: visible } } },
        recipes: { where: visible, select: { recipe: { select: { images: true } } }, orderBy: { addedAt: "desc" }, take: COVER_COUNT },
      },
      orderBy: [{ name: "asc" }],
    });
    return {
      result: collections.map(({ _count, recipes, ...collection }) => ({
        ...collection,
        recipeCount: _count.recipes,
        coverImages: recipes.flatMap(({ recipe }) => recipe.images.slice(0, 1)),
      })),
    };
  }

  async create(name: string, userId: string) {
    await this.assertNameIsFree(name, userId);
    return { result: await this.prisma.collection.create({ data: { name, userId } }) };
  }

  async rename(id: number, name: string, userId: string) {
    await this.assertNameIsFree(name, userId, id);
    return { result: await this.prisma.collection.update({ where: { id, userId }, data: { name } }) };
  }

  async delete(id: number, userId: string) {
    await this.prisma.collection.delete({ where: { id, userId } });
  }

  // Adding or removing twice is the same as once.
  async addRecipe(collectionId: number, slug: string, viewer: Viewer) {
    await this.assertMine(collectionId, viewer.id);
    const { id: recipeId } = await findViewableRecipe(this.prisma, slug, viewer);
    await this.prisma.collectionRecipe.upsert({
      where: { collectionId_recipeId: { collectionId, recipeId } },
      create: { collectionId, recipeId },
      update: {},
    });
  }

  async removeRecipe(collectionId: number, slug: string, viewer: Viewer) {
    await this.assertMine(collectionId, viewer.id);
    await this.prisma.collectionRecipe.deleteMany({ where: { collectionId, recipe: { slug } } });
  }

  private async assertMine(id: number, userId: string) {
    if (!(await this.prisma.collection.findUnique({ where: { id, userId } }))) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
  }

  private async assertNameIsFree(name: string, userId: string, exceptId?: number) {
    const existing = await this.prisma.collection.findFirst({
      where: { userId, name: { equals: escapeLike(name), mode: "insensitive" }, NOT: { id: exceptId } },
    });
    if (existing) {
      throw new AppError(ErrorCodes.RESOURCE_ALREADY_EXISTS, { fields: ["name"], name });
    }
  }
}
