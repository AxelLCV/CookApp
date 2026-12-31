-- Countries and regions of beverages get their own tables, with translations,
-- instead of being typed again for each beverage and each language.

-- AlterTable
ALTER TABLE "beverages" ADD COLUMN     "country_id" INTEGER,
ADD COLUMN     "region_id" INTEGER;

-- CreateTable
CREATE TABLE "countries" (
    "id" SERIAL NOT NULL,

    CONSTRAINT "countries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "countries_translations" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "language_id" INTEGER NOT NULL,
    "country_id" INTEGER NOT NULL,

    CONSTRAINT "countries_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regions" (
    "id" SERIAL NOT NULL,
    "country_id" INTEGER,

    CONSTRAINT "regions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regions_translations" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "language_id" INTEGER NOT NULL,
    "region_id" INTEGER NOT NULL,

    CONSTRAINT "regions_translations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "countries_translations_language_id_idx" ON "countries_translations"("language_id");

-- CreateIndex
CREATE UNIQUE INDEX "countries_translations_country_id_language_id_key" ON "countries_translations"("country_id", "language_id");

-- CreateIndex
CREATE INDEX "regions_country_id_idx" ON "regions"("country_id");

-- CreateIndex
CREATE INDEX "regions_translations_language_id_idx" ON "regions_translations"("language_id");

-- CreateIndex
CREATE UNIQUE INDEX "regions_translations_region_id_language_id_key" ON "regions_translations"("region_id", "language_id");

-- CreateIndex
CREATE INDEX "beverages_country_id_idx" ON "beverages"("country_id");

-- CreateIndex
CREATE INDEX "beverages_region_id_idx" ON "beverages"("region_id");

-- Move what was typed before. A country is recognised by its text in the first
-- language it was written in, whatever the case; the texts of the other
-- languages become its translations.
CREATE TEMPORARY TABLE "old_places" AS
SELECT t."beverage_id", t."language_id", t."id" AS "text_id",
       NULLIF(btrim(t."country"), '') AS "country", NULLIF(btrim(t."region"), '') AS "region",
       (SELECT lower(btrim(f."country")) FROM "beverages_translations" f
        WHERE f."beverage_id" = t."beverage_id" AND btrim(f."country") <> '' ORDER BY f."language_id" LIMIT 1) AS "country_key",
       (SELECT lower(btrim(f."region")) FROM "beverages_translations" f
        WHERE f."beverage_id" = t."beverage_id" AND btrim(f."region") <> '' ORDER BY f."language_id" LIMIT 1) AS "region_key"
FROM "beverages_translations" t;

ALTER TABLE "countries" ADD COLUMN "key" TEXT;
INSERT INTO "countries" ("key") SELECT DISTINCT "country_key" FROM "old_places" WHERE "country_key" IS NOT NULL ORDER BY 1;
INSERT INTO "countries_translations" ("name", "language_id", "country_id")
SELECT DISTINCT ON (c."id", o."language_id") o."country", o."language_id", c."id"
FROM "old_places" o JOIN "countries" c ON c."key" = o."country_key"
WHERE o."country" IS NOT NULL
ORDER BY c."id", o."language_id", o."text_id";

ALTER TABLE "regions" ADD COLUMN "key" TEXT;
INSERT INTO "regions" ("key", "country_id")
SELECT DISTINCT o."region_key", c."id"
FROM "old_places" o LEFT JOIN "countries" c ON c."key" = o."country_key"
WHERE o."region_key" IS NOT NULL ORDER BY 2, 1;
INSERT INTO "regions_translations" ("name", "language_id", "region_id")
SELECT DISTINCT ON (r."id", o."language_id") o."region", o."language_id", r."id"
FROM "old_places" o
LEFT JOIN "countries" c ON c."key" = o."country_key"
JOIN "regions" r ON r."key" = o."region_key" AND r."country_id" IS NOT DISTINCT FROM c."id"
WHERE o."region" IS NOT NULL
ORDER BY r."id", o."language_id", o."text_id";

UPDATE "beverages" b SET "country_id" = c."id"
FROM "old_places" o JOIN "countries" c ON c."key" = o."country_key"
WHERE o."beverage_id" = b."id";
UPDATE "beverages" b SET "region_id" = r."id"
FROM "old_places" o JOIN "regions" r ON r."key" = o."region_key"
WHERE o."beverage_id" = b."id" AND r."country_id" IS NOT DISTINCT FROM b."country_id";

ALTER TABLE "countries" DROP COLUMN "key";
ALTER TABLE "regions" DROP COLUMN "key";
ALTER TABLE "beverages_translations" DROP COLUMN "country", DROP COLUMN "region";
DROP TABLE "old_places";

-- AddForeignKey
ALTER TABLE "beverages" ADD CONSTRAINT "beverages_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beverages" ADD CONSTRAINT "beverages_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "countries_translations" ADD CONSTRAINT "countries_translations_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "languages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "countries_translations" ADD CONSTRAINT "countries_translations_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "countries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regions" ADD CONSTRAINT "regions_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regions_translations" ADD CONSTRAINT "regions_translations_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "languages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regions_translations" ADD CONSTRAINT "regions_translations_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

