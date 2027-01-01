import { z } from "zod";
import { Allergen, Diet } from "../generated/prisma/enums.js";
import { bodyId, nameSchema, urlId, webUrl } from "./common.schema.js";
const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugMessage = "Slug must contain only lowercase letters (a–z), numbers (0–9), and hyphens (-)";

const difficultySchema = z.enum(["EASY", "MEDIUM", "HARD"]);

const stepSchema = z.union([
  // `id` is only used when editing: it says which existing step this is, so its
  // translations in other languages are kept.
  // When editing, leaving out timerSeconds, image or ingredientLines keeps them
  // as they were; null (or an empty list) removes them.
  z.object({
    type: z.literal("text"),
    text: z.string().trim().min(1),
    id: bodyId.optional(),
    timerSeconds: z.number().int().positive().max(7 * 24 * 3600).nullable().optional(),
    image: webUrl.nullable().optional(),
    // Which lines of `ingredients` this step uses: 0 is the first one.
    ingredientLines: z.array(z.number().int().nonnegative()).max(200).optional(),
  }),
  // `portions`: how many portions of that recipe go into this one. null: as many
  // as this recipe makes. Leaving it out when editing keeps it as it was.
  z.object({ type: z.literal("recipe"), recipeId: bodyId, portions: z.number().int().positive().max(1000).nullable().optional() }),
]);

// "3" or "3,8" in the URL.
const idListSchema = z.string().transform((value) => value.split(",")).pipe(z.array(urlId).min(1).max(50));

const listOf = <T extends Record<string, string>>(values: T) =>
  z.string().transform((value) => value.split(",")).pipe(z.array(z.nativeEnum(values)).min(1).max(20));

const substituteSchema = z
  .object({ ingredientId: bodyId, quantity: z.number().positive().nullable().optional(), unitId: bodyId.nullable().optional() })
  .refine((item) => (item.quantity == null) === (item.unitId == null), { message: "quantity and unitId go together" });

// `id` is only used when editing: it says which existing line this is. Leaving
// out isOptional, note or substitutes then keeps them as they were.
const ingredientLineSchema = z.object({
  id: bodyId.optional(),
  ingredientId: bodyId,
  unitId: bodyId,
  quantity: z.number().positive(),
  // Optional heading, e.g. "Sauce", to group the lines of a long list.
  section: z.string().trim().min(1).max(100).nullable().optional(),
  isOptional: z.boolean().optional(),
  // How to prepare it, e.g. "finely chopped".
  note: z.string().trim().min(1).max(200).nullable().optional(),
  substitutes: z.array(substituteSchema).max(10).optional(),
});

const minutesSchema = z.number().int().nonnegative().nullable().optional();

// null clears an optional value that was set before.
export const createSchema = {
  body: z.object({
    name: nameSchema,
    description: z.string().nullable().optional(),
    stage: z.array(stepSchema).min(1),
    slug: z.string().regex(slugRegex, slugMessage),
    images: z.array(z.string()).optional(),
    part: z.number().int().positive(),
    difficulty: difficultySchema.nullable().optional(),
    price: z.number().gte(0).nullable().optional(),
    note: z.number().gte(0).lte(5).nullable().optional(),
    preparationTime: minutesSchema,
    cookingTime: minutesSchema,
    restTime: minutesSchema,
    isPublished: z.boolean().optional(),
    // Easy to take away, e.g. to work.
    isPortable: z.boolean().nullable().optional(),
    // false for a sauce, a side, a dessert: never suggested as a meal.
    isCompleteMeal: z.boolean().optional(),
    // false when it can only be made whole, like a pie.
    isDivisible: z.boolean().optional(),
    sourceName: z.string().trim().min(1).max(200).nullable().optional(),
    sourceUrl: webUrl.nullable().optional(),
    ingredients: z.array(ingredientLineSchema).optional(),
    ustensils: z.array(z.object({
      ustensilId: bodyId,
    })).optional(),
    tags: z.array(z.object({
      tagId: bodyId,
    })).optional(),
    beverages: z.array(z.object({
      beverageId: bodyId,
    })).optional(),
  }),
};

export type CreateInput = z.infer<typeof createSchema.body>;

// Not z.coerce.boolean(): that turns the text "false" into true.
const trueOrFalse = z.enum(["true", "false"]).transform((value) => value === "true");

export const getManySchema = {
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(10),
    sortBy: z.enum(['createdAt', 'note', 'preparationTime', 'price']).optional(),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
    authorId: z.string().optional(),
    favoritedByMe: trueOrFalse.optional(),
    search: z.string().optional(),
    // Recipes that have all of these tags / contain all of these ingredients.
    tagIds: idListSchema.optional(),
    ingredientIds: idListSchema.optional(),
    difficulty: difficultySchema.optional(),
    maxPrice: z.coerce.number().nonnegative().optional(),
    // Preparation + cooking + rest, in minutes.
    maxTime: z.coerce.number().int().nonnegative().max(1000000).optional(),
    // Only recipes whose ingredients are all in this household's kitchen
    // (whatever the quantities).
    availableInHousehold: z.string().optional(),
    // Only recipes whose utensils are all in this household's kitchen.
    makeableInHousehold: z.string().optional(),
    // Recipes known to respect all of these; a doubt excludes the recipe.
    diets: listOf(Diet).optional(),
    withoutAllergens: listOf(Allergen).optional(),
    // The same with the user's own diets, allergies and disliked ingredients.
    suitableForMe: trueOrFalse.optional(),
    // Month from 1 to 12.
    inSeason: z.coerce.number().int().min(1).max(12).optional(),
    isPortable: trueOrFalse.optional(),
    isCompleteMeal: trueOrFalse.optional(),
    collectionId: urlId.optional(),
    cookedByMe: trueOrFalse.optional(),
  }),
};

export type GetManyInput = z.infer<typeof getManySchema.query>;

export const getSchema = {
  params: z.object({
    slug: z.string().regex(slugRegex, slugMessage),
  }),
};

export type GetInput = z.infer<typeof getSchema.params>;

// The quantities are given for `portions`, or else for those of the recipe.
export const getDetailSchema = {
  ...getSchema,
  query: z.object({ portions: z.coerce.number().int().positive().max(1000).optional() }),
};

export const deleteSchema = {
  params: z.object({
    slug: z.string().regex(slugRegex, slugMessage),
  }),
};

export type DeleteInput = z.infer<typeof deleteSchema.params>;

export const copySchema = {
  params: getSchema.params,
  body: z.object({
    // Both are optional: by default the copy keeps the name.
    name: nameSchema.optional(),
    slug: z.string().regex(slugRegex, slugMessage).optional(),
  }),
};

export type CopyInput = z.infer<typeof copySchema.body>;

export const updateSchema = {
  params: getSchema.params,
  body: createSchema.body.partial(),
};

export type UpdateInput = z.infer<typeof updateSchema.body>;