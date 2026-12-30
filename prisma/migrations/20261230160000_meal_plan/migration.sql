-- AlterTable
ALTER TABLE "cooked_recipes" ADD COLUMN     "planned_meal_id" INTEGER;

-- AlterTable
ALTER TABLE "recipes" ADD COLUMN     "is_portable" BOOLEAN;

-- AlterTable
ALTER TABLE "households" ADD COLUMN     "personal_for_id" TEXT;

-- AlterTable
ALTER TABLE "households_members" ADD COLUMN     "shares_diet" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "shopping_list_items" ADD COLUMN     "planned_from" DATE,
ADD COLUMN     "planned_to" DATE;

-- CreateTable
CREATE TABLE "meal_types" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20),
    "position" INTEGER NOT NULL DEFAULT 100,

    CONSTRAINT "meal_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_types_translations" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "language_id" INTEGER NOT NULL,
    "meal_type_id" INTEGER NOT NULL,

    CONSTRAINT "meal_types_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "typical_meals" (
    "household_id" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "meal_type_id" INTEGER NOT NULL,
    "at_home" INTEGER NOT NULL,
    "to_go" INTEGER NOT NULL,

    CONSTRAINT "typical_meals_pkey" PRIMARY KEY ("household_id","weekday","meal_type_id")
);

-- CreateTable
CREATE TABLE "meal_headcounts" (
    "household_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "meal_type_id" INTEGER NOT NULL,
    "at_home" INTEGER NOT NULL,
    "to_go" INTEGER NOT NULL,

    CONSTRAINT "meal_headcounts_pkey" PRIMARY KEY ("household_id","date","meal_type_id")
);

-- CreateTable
CREATE TABLE "planned_meals" (
    "id" SERIAL NOT NULL,
    "household_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "meal_type_id" INTEGER NOT NULL,
    "recipe_id" INTEGER,
    "recipe_name" TEXT,
    "portions" INTEGER,
    "note" VARCHAR(500),
    "cooked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planned_meals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "meal_types_code_key" ON "meal_types"("code");

-- CreateIndex
CREATE INDEX "meal_types_translations_language_id_idx" ON "meal_types_translations"("language_id");

-- CreateIndex
CREATE UNIQUE INDEX "meal_types_translations_meal_type_id_language_id_key" ON "meal_types_translations"("meal_type_id", "language_id");

-- CreateIndex
CREATE INDEX "typical_meals_meal_type_id_idx" ON "typical_meals"("meal_type_id");

-- CreateIndex
CREATE INDEX "meal_headcounts_meal_type_id_idx" ON "meal_headcounts"("meal_type_id");

-- CreateIndex
CREATE INDEX "planned_meals_household_id_date_idx" ON "planned_meals"("household_id", "date");

-- CreateIndex
CREATE INDEX "planned_meals_meal_type_id_idx" ON "planned_meals"("meal_type_id");

-- CreateIndex
CREATE INDEX "planned_meals_recipe_id_idx" ON "planned_meals"("recipe_id");

-- CreateIndex
CREATE UNIQUE INDEX "cooked_recipes_planned_meal_id_key" ON "cooked_recipes"("planned_meal_id");

-- CreateIndex
CREATE UNIQUE INDEX "households_personal_for_id_key" ON "households"("personal_for_id");

-- AddForeignKey
ALTER TABLE "cooked_recipes" ADD CONSTRAINT "cooked_recipes_planned_meal_id_fkey" FOREIGN KEY ("planned_meal_id") REFERENCES "planned_meals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_types_translations" ADD CONSTRAINT "meal_types_translations_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "languages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_types_translations" ADD CONSTRAINT "meal_types_translations_meal_type_id_fkey" FOREIGN KEY ("meal_type_id") REFERENCES "meal_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "typical_meals" ADD CONSTRAINT "typical_meals_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "typical_meals" ADD CONSTRAINT "typical_meals_meal_type_id_fkey" FOREIGN KEY ("meal_type_id") REFERENCES "meal_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_headcounts" ADD CONSTRAINT "meal_headcounts_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_headcounts" ADD CONSTRAINT "meal_headcounts_meal_type_id_fkey" FOREIGN KEY ("meal_type_id") REFERENCES "meal_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_meals" ADD CONSTRAINT "planned_meals_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_meals" ADD CONSTRAINT "planned_meals_meal_type_id_fkey" FOREIGN KEY ("meal_type_id") REFERENCES "meal_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_meals" ADD CONSTRAINT "planned_meals_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "households" ADD CONSTRAINT "households_personal_for_id_fkey" FOREIGN KEY ("personal_for_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma can't describe
ALTER TABLE "typical_meals"
  ADD CONSTRAINT "typical_meals_weekday_check" CHECK ("weekday" BETWEEN 1 AND 7),
  ADD CONSTRAINT "typical_meals_people_check" CHECK ("at_home" >= 0 AND "to_go" >= 0);
ALTER TABLE "meal_headcounts"
  ADD CONSTRAINT "meal_headcounts_people_check" CHECK ("at_home" >= 0 AND "to_go" >= 0);
ALTER TABLE "planned_meals"
  ADD CONSTRAINT "planned_meals_has_content" CHECK ("recipe_name" IS NOT NULL OR "note" IS NOT NULL);

-- The people who created a household chose to be in it.
UPDATE "households_members" SET "shares_diet" = true WHERE "role" = 'OWNER';

-- Lunch and dinner, named in French and English, or in the first language if
-- there is neither.
INSERT INTO "meal_types" ("code", "position") VALUES ('lunch', 20), ('dinner', 40);
INSERT INTO "meal_types_translations" ("name", "language_id", "meal_type_id")
SELECT CASE
    WHEN l."code" = 'fr' THEN CASE m."code" WHEN 'lunch' THEN 'Déjeuner' ELSE 'Dîner' END
    ELSE CASE m."code" WHEN 'lunch' THEN 'Lunch' ELSE 'Dinner' END
  END, l."id", m."id"
FROM "languages" l CROSS JOIN "meal_types" m
WHERE l."code" IN ('fr', 'en')
   OR (l."id" = (SELECT MIN("id") FROM "languages") AND NOT EXISTS (SELECT 1 FROM "languages" WHERE "code" IN ('fr', 'en')));
