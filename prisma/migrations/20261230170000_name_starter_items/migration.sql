-- Names the starter items (wine, lunch, dinner) in French and English, whichever
-- way the languages are stored: code "fr" with locale "fr-FR", or the reverse.
-- The previous migrations only recognised the first, and gave French the
-- English names. A name that someone has changed since is left alone.
CREATE TEMPORARY TABLE "starter_names" AS
SELECT * FROM (VALUES
  ('category', 'wine', 'Vin', 'Wine'),
  ('meal', 'lunch', 'Déjeuner', 'Lunch'),
  ('meal', 'dinner', 'Dîner', 'Dinner')
) AS names("kind", "code", "fr", "en");

CREATE TEMPORARY TABLE "known_languages" AS
SELECT "id", lower(left("code", 2)) AS "language"
FROM "languages"
WHERE "code" ~* '^(fr|en)([-_]|$)';

UPDATE "beverages_categories_translations" t
SET "name" = n."fr"
FROM "beverages_categories" c, "starter_names" n, "known_languages" l
WHERE t."category_id" = c."id" AND n."kind" = 'category' AND n."code" = c."code"
  AND t."language_id" = l."id" AND l."language" = 'fr' AND t."name" = n."en";

UPDATE "meal_types_translations" t
SET "name" = n."fr"
FROM "meal_types" m, "starter_names" n, "known_languages" l
WHERE t."meal_type_id" = m."id" AND n."kind" = 'meal' AND n."code" = m."code"
  AND t."language_id" = l."id" AND l."language" = 'fr' AND t."name" = n."en";

INSERT INTO "beverages_categories_translations" ("name", "language_id", "category_id")
SELECT CASE l."language" WHEN 'fr' THEN n."fr" ELSE n."en" END, l."id", c."id"
FROM "beverages_categories" c
JOIN "starter_names" n ON n."kind" = 'category' AND n."code" = c."code"
CROSS JOIN "known_languages" l
ON CONFLICT ("category_id", "language_id") DO NOTHING;

INSERT INTO "meal_types_translations" ("name", "language_id", "meal_type_id")
SELECT CASE l."language" WHEN 'fr' THEN n."fr" ELSE n."en" END, l."id", m."id"
FROM "meal_types" m
JOIN "starter_names" n ON n."kind" = 'meal' AND n."code" = m."code"
CROSS JOIN "known_languages" l
ON CONFLICT ("meal_type_id", "language_id") DO NOTHING;

DROP TABLE "starter_names";
DROP TABLE "known_languages";
