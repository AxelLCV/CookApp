import { PrismaClient, Category, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput } from "../validators/categories.schema.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type CategoryRepo = IGenericRepository<
  Category,
  Prisma.CategoryCreateInput | Prisma.CategoryUncheckedCreateInput,
  Prisma.CategoryUpdateInput | Prisma.CategoryUncheckedUpdateInput,
  Prisma.CategoryWhereUniqueInput,
  Prisma.CategoryFindManyArgs
>;

const details = {
  id: true,
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.CategorySelect;

export class CategoriesService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: CategoryRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.categoryTranslation, "categoryId", { name: data.name, languageId });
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
      await assertNameIsFree(this.prisma.categoryTranslation, "categoryId", { name: data.name, languageId, exceptId: id });
    }
    const result = await this.repo.update(
      { id },
      {
        translations: data.name !== undefined ? {
          upsert: {
            where: { categoryId_languageId: { categoryId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.category.findMany({ select: details });
    return listNamedItems(items, query, languageOrder);
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.category.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }
}
