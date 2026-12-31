import { PrismaClient, Region, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput } from "../validators/regions.schema.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type RegionRepo = IGenericRepository<
  Region,
  Prisma.RegionCreateInput | Prisma.RegionUncheckedCreateInput,
  Prisma.RegionUpdateInput | Prisma.RegionUncheckedUpdateInput,
  Prisma.RegionWhereUniqueInput,
  Prisma.RegionFindManyArgs
>;

const details = {
  id: true,
  country: { select: { id: true, translations: { select: { name: true, languageId: true } } } },
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.RegionSelect;

export class RegionsService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: RegionRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.regionTranslation, "regionId", {
      name: data.name, languageId, among: { region: { countryId: data.countryId } },
    });
    const result = await this.repo.create({
      countryId: data.countryId,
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
      // Two countries can have a region with the same name.
      const countryId = data.countryId ?? (await this.get(id)).result.country?.id ?? null;
      await assertNameIsFree(this.prisma.regionTranslation, "regionId", { name: data.name, languageId, exceptId: id, among: { region: { countryId } } });
    }
    const result = await this.repo.update(
      { id },
      {
        countryId: data.countryId,
        translations: data.name !== undefined ? {
          upsert: {
            where: { regionId_languageId: { regionId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.region.findMany({ select: details });
    return listNamedItems(items, query, languageOrder);
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.region.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }
}
