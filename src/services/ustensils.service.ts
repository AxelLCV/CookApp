import { PrismaClient, Ustensil, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput } from "../validators/ustensils.schema.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type UstensilRepo = IGenericRepository<
  Ustensil,
  Prisma.UstensilCreateInput | Prisma.UstensilUncheckedCreateInput,
  Prisma.UstensilUpdateInput | Prisma.UstensilUncheckedUpdateInput,
  Prisma.UstensilWhereUniqueInput,
  Prisma.UstensilFindManyArgs
>;

const details = {
  id: true,
  image: true,
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.UstensilSelect;

export class UstensilsService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: UstensilRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.ustensilTranslation, "ustensilId", { name: data.name, languageId });
    const result = await this.repo.create({
      image: data.image,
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
      await assertNameIsFree(this.prisma.ustensilTranslation, "ustensilId", { name: data.name, languageId, exceptId: id });
    }
    const result = await this.repo.update(
      { id },
      {
        image: data.image,
        translations: data.name !== undefined ? {
          upsert: {
            where: { ustensilId_languageId: { ustensilId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.ustensil.findMany({ select: details });
    return listNamedItems(items, query, languageOrder);
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.ustensil.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }
}
