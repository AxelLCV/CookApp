import { PrismaClient, Tag, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput } from "../validators/tags.schema.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type TagRepo = IGenericRepository<
  Tag,
  Prisma.TagCreateInput | Prisma.TagUncheckedCreateInput,
  Prisma.TagUpdateInput | Prisma.TagUncheckedUpdateInput,
  Prisma.TagWhereUniqueInput,
  Prisma.TagFindManyArgs
>;

const details = {
  id: true,
  category: { select: { id: true, translations: { select: { name: true, languageId: true } } } },
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.TagSelect;

export class TagsService {
  // `prisma` is used directly for what the generic CRUD repo doesn't cover:
  // reading the translations.
  constructor(private repo: TagRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.tagTranslation, "tagId", { name: data.name, languageId });
    const result = await this.repo.create({
      categoryId: data.categoryId,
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
      await assertNameIsFree(this.prisma.tagTranslation, "tagId", { name: data.name, languageId, exceptId: id });
    }
    const result = await this.repo.update(
      { id },
      {
        categoryId: data.categoryId,
        translations: data.name !== undefined ? {
          upsert: {
            where: { tagId_languageId: { tagId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.tag.findMany({ select: details });
    return listNamedItems(items, query, languageOrder);
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.tag.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }
}
