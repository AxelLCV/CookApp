import { z } from "zod";
import { bodyId, idParamSchema, nameSchema, otherNamesSchema, urlId } from "./common.schema.js";

export { getManySchema, getSchema, deleteSchema } from "./common.schema.js";
export type { GetManyInput, DeleteInput } from "./common.schema.js";

export const createSchema = {
  body: z.object({
    name: nameSchema,
    otherNames: otherNamesSchema,
    type: z.enum(["WEIGHT", "VOLUME", "QUANTITY"]),
    code: z.string().trim().min(1).max(20).nullable().optional(),
  }),
};

export type CreateInput = z.infer<typeof createSchema.body>;

export const updateSchema = {
  params: idParamSchema,
  body: createSchema.body.partial(),
};

export type UpdateInput = z.infer<typeof updateSchema.body>;

export const addConversionSchema = {
  params: idParamSchema,
  body: z.object({
    targetUnitId: bodyId,
    factor: z.number().positive(),
  }),
};

export type AddConversionInput = z.infer<typeof addConversionSchema.body>;

export const getConversionsSchema = {
  params: idParamSchema,
};

export const removeConversionSchema = {
  params: z.object({
    id: urlId,
    targetUnitId: urlId,
  }),
};

export type RemoveConversionParams = z.infer<typeof removeConversionSchema.params>;

export const convertQuerySchema = {
  query: z.object({
    fromUnitId: urlId,
    toUnitId: urlId,
    quantity: z.coerce.number().nonnegative(),
    // Needed to go from a weight to a volume or a number of pieces.
    ingredientId: urlId.optional(),
  }),
};

export type ConvertQueryInput = z.infer<typeof convertQuerySchema.query>;
