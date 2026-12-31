import { z } from "zod";
import { idParamSchema, nameSchema, otherNamesSchema } from "./common.schema.js";

export { getManySchema, getSchema, deleteSchema } from "./common.schema.js";
export type { GetManyInput, DeleteInput } from "./common.schema.js";

export const createSchema = {
  body: z.object({
    name: nameSchema,
    otherNames: otherNamesSchema,
    image: z.string().url().nullable().optional(),
  }),
};

export type CreateInput = z.infer<typeof createSchema.body>;

export const updateSchema = {
  params: idParamSchema,
  body: createSchema.body.partial(),
};

export type UpdateInput = z.infer<typeof updateSchema.body>;
