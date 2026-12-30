-- Wines become beverages. Everything is renamed in place: no wine, translation
-- or link to a recipe is lost.
ALTER TABLE "wines" RENAME TO "beverages";
ALTER TABLE "beverages" RENAME CONSTRAINT "wines_pkey" TO "beverages_pkey";
ALTER SEQUENCE "wines_id_seq" RENAME TO "beverages_id_seq";

ALTER TABLE "wines_translations" RENAME TO "beverages_translations";
ALTER TABLE "beverages_translations" RENAME COLUMN "wine_id" TO "beverage_id";
ALTER TABLE "beverages_translations" RENAME CONSTRAINT "wines_translations_pkey" TO "beverages_translations_pkey";
ALTER TABLE "beverages_translations" RENAME CONSTRAINT "wines_translations_language_id_fkey" TO "beverages_translations_language_id_fkey";
ALTER TABLE "beverages_translations" RENAME CONSTRAINT "wines_translations_wine_id_fkey" TO "beverages_translations_beverage_id_fkey";
ALTER INDEX "wines_translations_wine_id_language_id_key" RENAME TO "beverages_translations_beverage_id_language_id_key";
ALTER INDEX "wines_translations_language_id_idx" RENAME TO "beverages_translations_language_id_idx";
ALTER SEQUENCE "wines_translations_id_seq" RENAME TO "beverages_translations_id_seq";

ALTER TABLE "recipes_wines" RENAME TO "recipes_beverages";
ALTER TABLE "recipes_beverages" RENAME COLUMN "wine_id" TO "beverage_id";
ALTER TABLE "recipes_beverages" RENAME CONSTRAINT "recipes_wines_pkey" TO "recipes_beverages_pkey";
ALTER TABLE "recipes_beverages" RENAME CONSTRAINT "recipes_wines_recipe_id_fkey" TO "recipes_beverages_recipe_id_fkey";
ALTER TABLE "recipes_beverages" RENAME CONSTRAINT "recipes_wines_wine_id_fkey" TO "recipes_beverages_beverage_id_fkey";
ALTER INDEX "recipes_wines_wine_id_idx" RENAME TO "recipes_beverages_beverage_id_idx";

-- Sub-categories: wine, beer, tea...
CREATE TABLE "beverages_categories" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20),

    CONSTRAINT "beverages_categories_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "beverages_categories_code_key" ON "beverages_categories"("code");

CREATE TABLE "beverages_categories_translations" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "language_id" INTEGER NOT NULL,
    "category_id" INTEGER NOT NULL,

    CONSTRAINT "beverages_categories_translations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "beverages_categories_translations_language_id_idx" ON "beverages_categories_translations"("language_id");
CREATE UNIQUE INDEX "beverages_categories_translations_category_id_language_id_key" ON "beverages_categories_translations"("category_id", "language_id");
ALTER TABLE "beverages_categories_translations" ADD CONSTRAINT "beverages_categories_translations_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "languages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "beverages_categories_translations" ADD CONSTRAINT "beverages_categories_translations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "beverages_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every existing beverage is a wine. The category is named in French and
-- English, or in the first language if there is neither.
INSERT INTO "beverages_categories" ("code") VALUES ('wine');
INSERT INTO "beverages_categories_translations" ("name", "language_id", "category_id")
SELECT CASE WHEN l."code" = 'fr' THEN 'Vin' ELSE 'Wine' END, l."id", c."id"
FROM "languages" l CROSS JOIN "beverages_categories" c
WHERE l."code" IN ('fr', 'en')
   OR (l."id" = (SELECT MIN("id") FROM "languages") AND NOT EXISTS (SELECT 1 FROM "languages" WHERE "code" IN ('fr', 'en')));

ALTER TABLE "beverages" ADD COLUMN "category_id" INTEGER;
UPDATE "beverages" SET "category_id" = (SELECT "id" FROM "beverages_categories" WHERE "code" = 'wine');
ALTER TABLE "beverages" ALTER COLUMN "category_id" SET NOT NULL;
CREATE INDEX "beverages_category_id_idx" ON "beverages"("category_id");
ALTER TABLE "beverages" ADD CONSTRAINT "beverages_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "beverages_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
