import { PrismaClient, MealType, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput } from "../validators/mealTypes.schema.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type MealTypeRepo = IGenericRepository<
  MealType,
  Prisma.MealTypeCreateInput | Prisma.MealTypeUncheckedCreateInput,
  Prisma.MealTypeUpdateInput | Prisma.MealTypeUncheckedUpdateInput,
  Prisma.MealTypeWhereUniqueInput,
  Prisma.MealTypeFindManyArgs
>;

const details = {
  id: true,
  code: true,
  position: true,
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.MealTypeSelect;

export class MealTypesService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: MealTypeRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.mealTypeTranslation, "mealTypeId", { name: data.name, languageId });
    const result = await this.repo.create({
      position: data.position,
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
      await assertNameIsFree(this.prisma.mealTypeTranslation, "mealTypeId", { name: data.name, languageId, exceptId: id });
    }
    const result = await this.repo.update(
      { id },
      {
        position: data.position,
        translations: data.name !== undefined ? {
          upsert: {
            where: { mealTypeId_languageId: { mealTypeId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.mealType.findMany({ select: details });
    // In the order of the day, rather than by name.
    const { result } = listNamedItems(items, { search: query.search }, languageOrder);
    return { result: result.sort((a, b) => a.position - b.position) };
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.mealType.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }
}
