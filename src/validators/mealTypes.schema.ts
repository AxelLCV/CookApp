import { z } from "zod";
import { idParamSchema, nameSchema } from "./common.schema.js";

export { getManySchema, getSchema, deleteSchema } from "./common.schema.js";
export type { GetManyInput, DeleteInput } from "./common.schema.js";

export const createSchema = {
  body: z.object({
    name: nameSchema,
    // Order within a day: lunch is 20 and dinner 40.
    position: z.number().int().min(0).max(1000).optional(),
  }),
};

export type CreateInput = z.infer<typeof createSchema.body>;

export const updateSchema = {
  params: idParamSchema,
  body: createSchema.body.partial(),
};

export type UpdateInput = z.infer<typeof updateSchema.body>;
