import { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { sortTranslations } from "../utils/languages.js";
import { canViewRecipe, findViewableRecipe, Viewer } from "../utils/viewer.js";
import { CookedInput, ListCookedInput } from "../validators/me.schema.js";

const entryInclude = {
  recipe: {
    select: {
      id: true, slug: true, images: true, isPublished: true, authorId: true,
      translations: { select: { name: true, languageId: true } },
    },
  },
} satisfies Prisma.CookedRecipeInclude;

type Entry = Prisma.CookedRecipeGetPayload<{ include: typeof entryInclude }>;

// Private to each user: every query is limited to their own entries.
export class CookedService {
  constructor(private prisma: PrismaClient) {}

  async add(slug: string, data: CookedInput, viewer: Viewer, languageOrder: number[]) {
    const recipe = await findViewableRecipe(this.prisma, slug, viewer);
    const translations = await this.prisma.recipeTranslation.findMany({ where: { recipeId: recipe.id } });
    const entry = await this.prisma.cookedRecipe.create({
      data: {
        ...data,
        userId: viewer.id,
        recipeId: recipe.id,
        recipeName: sortTranslations(translations, languageOrder)[0]?.name ?? slug,
      },
      include: entryInclude,
    });
    return { result: this.present(entry, viewer) };
  }

  async getMany({ page, limit, recipeId }: ListCookedInput, viewer: Viewer) {
    const where = { userId: viewer.id, recipeId };
    const [entries, total] = await Promise.all([
      this.prisma.cookedRecipe.findMany({
        where,
        include: entryInclude,
        orderBy: [{ cookedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.cookedRecipe.count({ where }),
    ]);
    return {
      result: entries.map((entry) => this.present(entry, viewer)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async update(id: number, data: CookedInput, viewer: Viewer) {
    const entry = await this.prisma.cookedRecipe.update({ where: { id, userId: viewer.id }, data, include: entryInclude });
    return { result: this.present(entry, viewer) };
  }

  async delete(id: number, viewer: Viewer) {
    await this.prisma.cookedRecipe.delete({ where: { id, userId: viewer.id } });
  }

  // Once a recipe is deleted or unpublished, only the name it had is shown.
  private present({ recipe, userId, recipeId, ...entry }: Entry, viewer: Viewer) {
    return { ...entry, recipe: recipe && canViewRecipe(recipe, viewer) ? recipe : null };
  }
}
