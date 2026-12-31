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
  country: { select: { id: true, translations: { select: { name: true, languageId: true } } } },
  region: { select: { id: true, translations: { select: { name: true, languageId: true } } } },
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.BeverageSelect;

export class BeveragesService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: BeverageRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    const place = await this.findPlace(data, { countryId: null, regionId: null });
    // Two beverages can share a name if they come from different places, or
    // belong to different categories.
    await assertNameIsFree(this.prisma.beverageTranslation, "beverageId", {
      name: data.name,
      languageId,
      among: { beverage: { categoryId: data.categoryId, ...place } },
    });
    const result = await this.repo.create({
      categoryId: data.categoryId,
      ...place,
      image: data.image,
      translations: { create: { name: data.name, languageId } }
    });
    return { result };
  }

  async update(id: number, data: UpdateInput, languageId: number) {
    const current = assertFound(await this.prisma.beverage.findUnique({ where: { id }, include: { translations: { orderBy: { id: "asc" } } } }));
    const place = await this.findPlace(data, current);
    const name = data.name ?? (current.translations.find((text) => text.languageId === languageId) ?? current.translations[0])?.name;
    if (name !== undefined) {
      const categoryId = data.categoryId ?? current.categoryId;
      await assertNameIsFree(this.prisma.beverageTranslation, "beverageId", { name, languageId, exceptId: id, among: { beverage: { categoryId, ...place } } });
    }
    const result = await this.repo.update(
      { id },
      {
        categoryId: data.categoryId,
        ...place,
        image: data.image,
        translations: data.name !== undefined ? {
          upsert: {
            where: { beverageId_languageId: { beverageId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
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

  // The country and region once `data` is applied. They always go together:
  // choosing a region also chooses its country, and changing the country leaves
  // a region of the previous one.
  private async findPlace(data: UpdateInput, current: { countryId: number | null; regionId: number | null }) {
    const countryId = data.countryId === undefined ? current.countryId : data.countryId;
    const regionId = data.regionId === undefined ? current.regionId : data.regionId;
    if (regionId === null) return { countryId, regionId };
    const region = assertFound(await this.prisma.region.findUnique({ where: { id: regionId } }));
    if (data.regionId === undefined && region.countryId !== countryId) return { countryId, regionId: null };
    return { countryId: region.countryId ?? countryId, regionId };
  }
}
