import { z } from "zod";

// Largest value of a Postgres integer: a bigger id can't exist.
const MAX_ID = 2147483647;

// An id from the request body, and one from the URL (which is always text).
// Both must be whole numbers: "6.5" used to be rounded and hit another item.
export const bodyId = z.number().int().positive().max(MAX_ID);
export const urlId = z.coerce.number().int().positive().max(MAX_ID);

export const nameSchema = z.string().trim().min(1).max(200);

// The name in other languages than the user's, saved with the item.
export const otherNamesSchema = z.array(z.object({ languageId: bodyId, name: nameSchema })).max(20).optional();

export type OtherNames = z.infer<typeof otherNamesSchema>;

// A web address. z.url() alone would also accept "javascript:...".
export const webUrl = z.string().url().max(2000).regex(/^https?:\/\//i, "Must start with http:// or https://");

export const uniqueList = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z.array(item).max(max).transform((items): z.output<T>[] => [...new Set(items)]);

export const idParamSchema = z.object({
  id: urlId,
});

export const getSchema = {
  params: idParamSchema,
};

export const deleteSchema = {
  params: idParamSchema,
};

export type DeleteInput = z.infer<typeof idParamSchema>;

export const searchQuerySchema = z.object({
  search: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
});

export const getManySchema = {
  query: searchQuerySchema,
};

export type GetManyInput = z.infer<typeof searchQuerySchema>;
