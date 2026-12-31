import { PrismaClient, Ingredient, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput, AddUnitInput } from "../validators/ingredients.schema.js";
import { getLanguageOrder, sortTranslations } from "../utils/languages.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type IngredientRepo = IGenericRepository<
  Ingredient,
  Prisma.IngredientCreateInput | Prisma.IngredientUncheckedCreateInput,
  Prisma.IngredientUpdateInput | Prisma.IngredientUncheckedUpdateInput,
  Prisma.IngredientWhereUniqueInput,
  Prisma.IngredientFindManyArgs
>;

// The columns that are saved as they were sent. A price is replaced as a whole.
const details = ({ name, unitIds, price, priceQuantity, priceUnitId, ...columns }: UpdateInput) => ({
  ...columns,
  ...(price === undefined ? {}
    : price === null ? { price: null, priceQuantity: null, priceUnitId: null }
    : { price, priceQuantity: priceQuantity ?? 1, priceUnitId }),
});

const toUnits = (unitIds: number[]) => unitIds.map((unitId, index) => ({ unitId, isDefault: index === 0 }));

export class IngredientsService {
  // `prisma` is used directly for operations the generic CRUD repo doesn't
  // cover: reading ingredients with their allowed units, managing the
  // ingredient <-> unit join table, and deleting safely.
  constructor(private repo: IngredientRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.ingredientTranslation, "ingredientId", { name: data.name, languageId });
    const result = await this.repo.create({
      ...details(data),
      departmentId: data.departmentId,
      units: data.unitIds ? { create: toUnits(data.unitIds) } : undefined,
      translations: {
        create: {
          name: data.name,
          languageId: languageId
        }
      }
    });
    return { result };
  }

  async update(id: number, data: UpdateInput, languageId: number) {
    if (data.name !== undefined) {
      await assertNameIsFree(this.prisma.ingredientTranslation, "ingredientId", { name: data.name, languageId, exceptId: id });
    }
    const result = await this.repo.update(
      { id },
      {
        ...details(data),
        units: data.unitIds ? { deleteMany: {}, create: toUnits(data.unitIds) } : undefined,
        translations: data.name !== undefined ? {
          upsert: {
            where: { ingredientId_languageId: { ingredientId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.ingredient.findMany({
      where: query.unchecked ? { OR: [{ allergensChecked: false }, { origin: null }, { containsAlcohol: null }, { origin: "MEAT", containsPork: null }] } : {},
      select: {
        id: true,
        image: true,
        departmentId: true,
        allergens: true,
        allergensChecked: true,
        origin: true,
        seasonMonths: true,
        translations: { select: { name: true, languageId: true } },
        units: { select: { unitId: true, isDefault: true } },
      },
    });
    return listNamedItems(items, query, languageOrder);
  }

  // Shopping lists keep the ingredient's name as plain text, instead of ending
  // up with a blank line. Everything is undone if the ingredient is still used
  // by a recipe or a kitchen.
  async delete(data: DeleteInput) {
    const result = await this.prisma.$transaction(async (tx) => {
      const items = await tx.shoppingListItem.findMany({
        where: { ingredientId: data.id, customLabel: null },
        select: { id: true, addedBy: { select: { languageId: true } } },
      });
      if (items.length > 0) {
        const translations = await tx.ingredientTranslation.findMany({ where: { ingredientId: data.id } });
        for (const item of items) {
          const order = await getLanguageOrder(tx, item.addedBy?.languageId ?? 0);
          const customLabel = sortTranslations(translations, order)[0]?.name ?? "?";
          await tx.shoppingListItem.update({ where: { id: item.id }, data: { customLabel } });
        }
      }
      return tx.ingredient.delete({ where: { id: data.id } });
    });
    return { result };
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.ingredient.findUnique({
      where: { id },
      include: {
        translations: { select: { name: true, languageId: true } },
        units: { include: { unit: { include: { translations: { select: { name: true, languageId: true } } } } } },
      },
    }));
    return { result };
  }

  // An ingredient has at most one default unit: choosing one replaces the other.
  async addUnit(id: number, data: AddUnitInput) {
    const isDefault = data.isDefault ?? false;
    const result = await this.prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.ingredientUnit.updateMany({ where: { ingredientId: id }, data: { isDefault: false } });
      }
      return tx.ingredientUnit.upsert({
        where: { ingredientId_unitId: { ingredientId: id, unitId: data.unitId } },
        create: { ingredientId: id, unitId: data.unitId, isDefault },
        update: { isDefault },
      });
    });
    return { result };
  }

  async removeUnit(id: number, unitId: number) {
    await this.prisma.ingredientUnit.delete({
      where: { ingredientId_unitId: { ingredientId: id, unitId } },
    });
  }
}
