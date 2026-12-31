import { PrismaClient, Country, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput } from "../validators/countries.schema.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type CountryRepo = IGenericRepository<
  Country,
  Prisma.CountryCreateInput | Prisma.CountryUncheckedCreateInput,
  Prisma.CountryUpdateInput | Prisma.CountryUncheckedUpdateInput,
  Prisma.CountryWhereUniqueInput,
  Prisma.CountryFindManyArgs
>;

const details = {
  id: true,
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.CountrySelect;

export class CountriesService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: CountryRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.countryTranslation, "countryId", { name: data.name, languageId });
    const result = await this.repo.create({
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
      await assertNameIsFree(this.prisma.countryTranslation, "countryId", { name: data.name, languageId, exceptId: id });
    }
    const result = await this.repo.update(
      { id },
      {
        translations: data.name !== undefined ? {
          upsert: {
            where: { countryId_languageId: { countryId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.country.findMany({ select: details });
    return listNamedItems(items, query, languageOrder);
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.country.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }
}
