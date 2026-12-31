import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { sortTranslations } from "../utils/languages.js";
import { escapeLike, normalizeText } from "../utils/text.js";

type NamedItem = { translations: { name: string; languageId: number }[] };
type ListQuery = { search?: string; page?: number; limit?: number };

// Search, alphabetical order and optional paging for the reference tables.
// Done here rather than in SQL because the name to sort by depends on which
// translations exist; these tables stay small (hundreds of rows).
export function listNamedItems<T extends NamedItem>(items: T[], query: ListQuery, languageOrder: number[]) {
  const displayName = (item: T) => sortTranslations(item.translations, languageOrder)[0]?.name ?? "";
  const search = normalizeText(query.search ?? "");

  // Typing "eau" must offer "Eau" before "Agneau": the names that are the text
  // come first, then those that start with it.
  const rank = (name: string) => {
    const text = normalizeText(name);
    return !search || text === search ? 0 : text.startsWith(search) ? 1 : 2;
  };

  const found = items
    .filter((item) => !search || item.translations.some(({ name }) => normalizeText(name).includes(search)))
    .map((item) => ({ item, name: displayName(item) }))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
    .map(({ item }) => item);

  // Without a limit the whole list is returned, as the app expects today.
  const { page = 1, limit } = query;
  if (!limit) {
    return { result: found };
  }
  return {
    result: found.slice((page - 1) * limit, page * limit),
    meta: { total: found.length, page, limit, totalPages: Math.ceil(found.length / limit) },
  };
}

type TranslationDelegate = { findFirst(args: any): Promise<unknown> };

// Refuses a name that another item already has in the same language, ignoring
// case. `itemField` is the column pointing to the item, e.g. "tagId".
export async function assertNameIsFree(
  translations: TranslationDelegate,
  itemField: string,
  { name, languageId, exceptId, sameAlso = {}, among = {} }: {
    name: string;
    languageId: number;
    exceptId?: number;
    sameAlso?: Record<string, string | null | undefined>;
    // Only compares with these items, e.g. those of one category.
    among?: object;
  }
) {
  const equals = (text: string) => ({ equals: escapeLike(text), mode: "insensitive" });
  const existing = await translations.findFirst({
    where: {
      ...among,
      languageId,
      name: equals(name),
      ...Object.fromEntries(Object.entries(sameAlso).map(([field, text]) => [field, text ? equals(text) : null])),
      ...(exceptId === undefined ? {} : { NOT: { [itemField]: exceptId } }),
    },
  });
  if (existing) {
    throw new AppError(ErrorCodes.RESOURCE_ALREADY_EXISTS, { fields: ["name"], name });
  }
}

export function assertFound<T>(item: T | null): T {
  if (!item) {
    throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
  }
  return item;
}
