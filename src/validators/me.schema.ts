import { z } from "zod";
import { Allergen, Diet, UnsuitableRecipes } from "../generated/prisma/enums.js";
import { bodyId, uniqueList, urlId } from "./common.schema.js";
import { getSchema as getRecipeSchema } from "./recipes.schema.js";

const portionsSchema = z.number().int().positive().max(1000).nullable();

export const updatePreferencesSchema = {
  body: z.object({
    diets: uniqueList(z.nativeEnum(Diet), 10).optional(),
    allergies: uniqueList(z.nativeEnum(Allergen), 14).optional(),
    unsuitableRecipes: z.nativeEnum(UnsuitableRecipes).optional(),
    dislikedIngredientIds: uniqueList(bodyId, 200).optional(),
    defaultPortions: portionsSchema.optional(),
    defaultHouseholdId: z.string().nullable().optional(),
  }),
};

export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema.body>;

const DAY = 24 * 60 * 60 * 1000;

const cookedFields = z.object({
  // "2026-12-30" or a full date and time. A day of margin for time zones.
  cookedAt: z
    .union([z.string().date(), z.string().datetime({ offset: true })])
    .transform((value) => new Date(value))
    .refine((date) => date.getTime() <= Date.now() + DAY, "The date is in the future"),
  portions: portionsSchema,
  note: z.string().trim().min(1).max(2000).nullable(),
}).partial();

export const addCookedSchema = { params: getRecipeSchema.params, body: cookedFields };
export const cookedIdSchema = { params: z.object({ id: urlId }) };
export const updateCookedSchema = { ...cookedIdSchema, body: cookedFields };
export const listCookedSchema = {
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    recipeId: urlId.optional(),
  }),
};

export type CookedInput = z.infer<typeof cookedFields>;
export type ListCookedInput = z.infer<typeof listCookedSchema.query>;
