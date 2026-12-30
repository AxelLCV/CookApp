import { z } from "zod";
import { idParamSchema, urlId } from "./common.schema.js";
import { getSchema as getRecipeSchema } from "./recipes.schema.js";

const body = z.object({ name: z.string().trim().min(1).max(100) });

export const createSchema = { body };
export const getSchema = { params: idParamSchema };
export const updateSchema = { params: idParamSchema, body };
export const recipeSchema = { params: getRecipeSchema.params.extend({ id: urlId }) };
