import { Request, Response, NextFunction } from "express";
import { PrismaClient } from "../generated/prisma/client.js";

type Translation = { languageId: number };

export async function getDefaultLanguageId(prisma: Pick<PrismaClient, "language">): Promise<number | null> {
  const language = await prisma.language.findFirst({ where: { isActive: true }, orderBy: { id: "asc" } });
  return language?.id ?? null;
}

// Every language, from the most to the least useful to someone who reads
// `languageId`: that language, its fallback, then the others.
export async function getLanguageOrder(prisma: Pick<PrismaClient, "language">, languageId: number): Promise<number[]> {
  const languages = await prisma.language.findMany({
    select: { id: true, code: true, locale: true, fallback: true },
    orderBy: { id: "asc" },
  });
  const order = [languageId];
  let current = languages.find((language) => language.id === languageId);
  while (current?.fallback) {
    const wanted = current.fallback;
    current = languages.find(
      (language) => !order.includes(language.id) && (language.locale === wanted || language.code === wanted)
    );
    if (current) order.push(current.id);
  }
  return [...order, ...languages.map((language) => language.id).filter((id) => !order.includes(id))];
}

export function sortTranslations<T extends Translation>(translations: T[], languageOrder: number[]): T[] {
  const rank = (translation: T) => {
    const index = languageOrder.indexOf(translation.languageId);
    return index === -1 ? languageOrder.length : index;
  };
  return [...translations].sort((a, b) => rank(a) - rank(b));
}

function localize(value: unknown, languageOrder: number[]): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => localize(item, languageOrder));
  }
  if (value === null || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key === "translations" && Array.isArray(child)
        ? sortTranslations(child as Translation[], languageOrder)
        : localize(child, languageOrder),
    ])
  );
}

// Puts the best translation first in every `translations` list we send, at any
// depth: the app shows translations[0], so nothing appears without a name just
// because it hasn't been translated yet.
export function localizeResponses(req: Request, res: Response, next: NextFunction) {
  const json = res.json.bind(res);
  res.json = (body) => json(req.user ? localize(body, req.user.languageOrder) : body);
  next();
}
