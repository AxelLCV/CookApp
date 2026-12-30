import { PrismaClient, Beverage, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput } from "../validators/beverages.schema.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type BeverageRepo = IGenericRepository<
  Beverage,
  Prisma.BeverageCreateInput | Prisma.BeverageUncheckedCreateInput,
  Prisma.BeverageUpdateInput | Prisma.BeverageUncheckedUpdateInput,
  Prisma.BeverageWhereUniqueInput,
  Prisma.BeverageFindManyArgs
>;

const details = {
  id: true,
  image: true,
  category: { select: { id: true, code: true, translations: { select: { name: true, languageId: true } } } },
  translations: { select: { name: true, country: true, region: true, languageId: true } },
} satisfies Prisma.BeverageSelect;

export class BeveragesService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: BeverageRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.beverageTranslation, "beverageId", {
      name: data.name,
      languageId,
      sameAlso: { country: data.country, region: data.region },
      among: { beverage: { categoryId: data.categoryId } },
    });
    const result = await this.repo.create({
      categoryId: data.categoryId,
      image: data.image,
      translations: {
        create: {
          name: data.name,
          country: data.country,
          region: data.region,
          languageId: languageId
        }
      }
    });
    return { result };
  }

  async update(id: number, data: UpdateInput, languageId: number) {
    const changesText = data.name !== undefined || data.country !== undefined || data.region !== undefined;
    const text = await this.mergeText(id, data, languageId);
    if (changesText || data.categoryId !== undefined) {
      const categoryId = data.categoryId ?? (await this.get(id)).result.category.id;
      // Two beverages can share a name if they come from different places, or
      // belong to different categories.
      const { name, country, region } = text;
      await assertNameIsFree(this.prisma.beverageTranslation, "beverageId", { name, languageId, exceptId: id, sameAlso: { country, region }, among: { beverage: { categoryId } } });
    }
    const result = await this.repo.update(
      { id },
      {
        categoryId: data.categoryId,
        image: data.image,
        translations: changesText ? {
          upsert: {
            where: { beverageId_languageId: { beverageId: id, languageId } },
            create: { ...text, languageId },
            update: text,
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.beverage.findMany({ where: { categoryId: query.categoryId }, select: details });
    return listNamedItems(items, query, languageOrder);
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.beverage.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }

  // The beverage's text in one language once `data` is applied. When there is none
  // yet in that language, the missing parts come from an existing translation,
  // so that translating only the country doesn't leave the beverage without a name.
  private async mergeText(id: number, data: UpdateInput, languageId: number) {
    const translations = await this.prisma.beverageTranslation.findMany({ where: { beverageId: id }, orderBy: { id: "asc" } });
    const current = translations.find((translation) => translation.languageId === languageId) ?? translations[0];
    return {
      name: data.name ?? current?.name ?? "",
      country: data.country !== undefined ? data.country : current?.country ?? null,
      region: data.region !== undefined ? data.region : current?.region ?? null,
    };
  }
}
