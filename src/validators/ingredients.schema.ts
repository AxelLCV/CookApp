import { z } from "zod";
import { Allergen, IngredientOrigin } from "../generated/prisma/enums.js";
import { bodyId, idParamSchema, nameSchema, otherNamesSchema, searchQuerySchema, uniqueList, urlId } from "./common.schema.js";

export { getSchema, deleteSchema } from "./common.schema.js";
export type { DeleteInput } from "./common.schema.js";

export const getManySchema = {
  query: searchQuerySchema.extend({
    // Ingredients whose allergens or diets still have to be filled in.
    unchecked: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  }),
};

export type GetManyInput = z.infer<typeof getManySchema.query>;

const per100g = (max: number) => z.number().nonnegative().max(max).nullable().optional();

const fields = z.object({
  name: nameSchema,
  otherNames: otherNamesSchema,
  departmentId: bodyId,
  density: z.number().positive().nullable().optional(),
  averageWeight: z.number().positive().nullable().optional(),
  image: z.string().url().nullable().optional(),
  allergens: uniqueList(z.nativeEnum(Allergen), 14).optional(),
  // To be set to true by whoever has checked the list, even an empty one.
  allergensChecked: z.boolean().optional(),
  origin: z.nativeEnum(IngredientOrigin).nullable().optional(),
  containsPork: z.boolean().nullable().optional(),
  containsAlcohol: z.boolean().nullable().optional(),
  calories: per100g(1000),
  protein: per100g(100),
  carbs: per100g(100),
  fat: per100g(100),
  // `price` for `priceQuantity` (1 by default) of `priceUnitId`.
  price: z.number().nonnegative().nullable().optional(),
  priceQuantity: z.number().positive().optional(),
  priceUnitId: bodyId.optional(),
  seasonMonths: uniqueList(z.number().int().min(1).max(12), 12).optional(),
  // The units offered first for this ingredient: the first one is the default.
  // Replaces the whole list.
  unitIds: uniqueList(bodyId, 50).optional(),
});

type PriceFields = Pick<z.infer<typeof fields>, "price" | "priceQuantity" | "priceUnitId">;
const isPriceWhole = ({ price, priceQuantity, priceUnitId }: PriceFields) =>
  typeof price === "number" ? priceUnitId !== undefined : priceQuantity === undefined && priceUnitId === undefined;
const priceError = { message: "price and priceUnitId go together", path: ["price"] };

export const createSchema = {
  body: fields.refine(isPriceWhole, priceError),
};

export type CreateInput = z.infer<typeof createSchema.body>;

export const updateSchema = {
  params: idParamSchema,
  body: fields.partial().refine(isPriceWhole, priceError),
};

export type UpdateInput = z.infer<typeof updateSchema.body>;

export const addUnitSchema = {
  params: idParamSchema,
  body: z.object({
    unitId: bodyId,
    isDefault: z.boolean().optional(),
  }),
};

export type AddUnitInput = z.infer<typeof addUnitSchema.body>;

export const removeUnitSchema = {
  params: z.object({
    id: urlId,
    unitId: urlId,
  }),
};

export type RemoveUnitParams = z.infer<typeof removeUnitSchema.params>;
