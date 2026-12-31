import { z } from "zod";
import { bodyId, idParamSchema, nameSchema, otherNamesSchema, searchQuerySchema, urlId } from "./common.schema.js";

export { getSchema, deleteSchema } from "./common.schema.js";
export type { DeleteInput } from "./common.schema.js";

export const getManySchema = {
  query: searchQuerySchema.extend({ categoryId: urlId.optional() }),
};

export type GetManyInput = z.infer<typeof getManySchema.query>;

export const createSchema = {
  body: z.object({
    name: nameSchema,
    otherNames: otherNamesSchema,
    categoryId: bodyId,
    countryId: bodyId.nullable().optional(),
    regionId: bodyId.nullable().optional(),
    image: z.string().url().nullable().optional(),
  }),
};

export type CreateInput = z.infer<typeof createSchema.body>;

export const updateSchema = {
  params: idParamSchema,
  body: createSchema.body.partial(),
};

export type UpdateInput = z.infer<typeof updateSchema.body>;
