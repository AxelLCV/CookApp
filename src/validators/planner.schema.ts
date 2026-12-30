import { z } from "zod";
import { bodyId, uniqueList, urlId } from "./common.schema.js";
import { getSchema as getRecipeSchema } from "./recipes.schema.js";
import { addCookedSchema } from "./me.schema.js";
import { daysBetween, parseDay } from "../utils/dates.js";

const MAX_DAYS = 62;

// "2027-01-04"
const daySchema = z.string().date().transform(parseDay);
const householdParams = z.object({ id: z.string() });
const plannedMealParams = householdParams.extend({ plannedMealId: urlId });

const rangeSchema = z
  .object({ from: daySchema, to: daySchema })
  .refine(({ from, to }) => to >= from && daysBetween(from, to) < MAX_DAYS, {
    message: `"to" must be after "from", by ${MAX_DAYS} days at most`,
    path: ["to"],
  });

const peopleSchema = z.number().int().nonnegative().max(1000);
const portionsSchema = z.number().int().positive().max(1000);
const noteSchema = z.string().trim().min(1).max(500);

export const householdSchema = { params: householdParams };
export const plannedMealSchema = { params: plannedMealParams };
export const rangeQuerySchema = { params: householdParams, query: rangeSchema };
export const rangeBodySchema = { params: householdParams, body: rangeSchema };

export const typicalWeekSchema = {
  params: householdParams,
  body: z.object({
    meals: z
      .array(z.object({ weekday: z.number().int().min(1).max(7), mealTypeId: bodyId, atHome: peopleSchema, toGo: peopleSchema.default(0) }))
      .max(200)
      .refine((meals) => new Set(meals.map((meal) => `${meal.weekday}|${meal.mealTypeId}`)).size === meals.length, "The same meal is given twice"),
  }),
};

export const mealSchema = { params: householdParams.extend({ date: daySchema, mealTypeId: urlId }) };
export const headcountSchema = {
  ...mealSchema,
  body: z.object({
    atHome: peopleSchema,
    toGo: peopleSchema.default(0),
    // Also gives the dishes already planned for this meal the new number of portions.
    updatePortions: z.boolean().default(false),
  }),
};

const dishFields = z.object({
  date: daySchema,
  mealTypeId: bodyId,
  recipeSlug: getRecipeSchema.params.shape.slug.nullable().optional(),
  note: noteSchema.nullable().optional(),
  // Left out: as many as the people expected at this meal.
  portions: portionsSchema.nullable().optional(),
});

export const addDishSchema = {
  params: householdParams,
  body: dishFields.refine((dish) => dish.recipeSlug || dish.note, "recipeSlug or note is required"),
};
export const updateDishSchema = { params: plannedMealParams, body: dishFields.partial() };

export const copySchema = {
  params: householdParams,
  body: z
    .object({
      from: daySchema,
      to: daySchema,
      days: z.number().int().positive().max(31).default(7),
      // Replaces what is already planned there, except what has been cooked.
      replace: z.boolean().default(false),
    })
    .refine(({ from, to }) => from.getTime() !== to.getTime(), { message: "Both dates are the same", path: ["to"] }),
};

export const cookSchema = {
  params: plannedMealParams,
  body: addCookedSchema.body.pick({ cookedAt: true, note: true }).extend({
    // What to take out of the household's stock. Left out: nothing.
    stockUse: z.array(z.object({ ingredientId: bodyId, unitId: bodyId, quantity: z.number().positive() })).max(200).default([]),
  }),
};

export const sharingSchema = { params: householdParams, body: z.object({ sharesDiet: z.boolean() }) };

const WISHES = ["QUICK", "BATCH_COOKING", "LOW_BUDGET", "LESS_MEAT", "FAVORITES", "NEW_RECIPES"] as const;
const wishSchema = z.string().trim().max(1000).optional();

export const suggestSchema = {
  params: householdParams,
  body: z.object({
    // Any days, not necessarily in a row.
    dates: z
      .array(daySchema)
      .min(1)
      .max(31)
      .refine((dates) => {
        const times = dates.map((date) => date.getTime());
        return daysBetween(new Date(Math.min(...times)), new Date(Math.max(...times))) < MAX_DAYS;
      }, `The dates must be within ${MAX_DAYS} days`),
    prompt: wishSchema,
    wishes: uniqueList(z.enum(WISHES), WISHES.length).default([]),
    useStock: z.boolean().default(true),
    // To adjust earlier suggestions: what they are now, and what to change.
    current: z
      .array(z.object({ date: daySchema, mealTypeId: bodyId, recipeSlug: getRecipeSchema.params.shape.slug.nullable() }))
      .max(200)
      .default([]),
    change: wishSchema,
  }),
};

export type SuggestInput = z.infer<typeof suggestSchema.body>;
export type Range = z.infer<typeof rangeSchema>;
export type TypicalWeekInput = z.infer<typeof typicalWeekSchema.body>;
export type MealParams = z.infer<typeof mealSchema.params>;
export type HeadcountInput = z.infer<typeof headcountSchema.body>;
export type AddDishInput = z.infer<typeof addDishSchema.body>;
export type UpdateDishInput = z.infer<typeof updateDishSchema.body>;
export type CopyInput = z.infer<typeof copySchema.body>;
export type CookInput = z.infer<typeof cookSchema.body>;
