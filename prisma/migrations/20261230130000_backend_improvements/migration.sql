-- DropForeignKey
ALTER TABLE "recipes" DROP CONSTRAINT "recipes_author_id_fkey";

-- DropForeignKey
ALTER TABLE "conversions_units" DROP CONSTRAINT "conversions_units_base_id_fkey";

-- DropForeignKey
ALTER TABLE "conversions_units" DROP CONSTRAINT "conversions_units_target_id_fkey";

-- DropForeignKey
ALTER TABLE "ingredients_units" DROP CONSTRAINT "ingredients_units_ingredient_id_fkey";

-- DropForeignKey
ALTER TABLE "ingredients_units" DROP CONSTRAINT "ingredients_units_unit_id_fkey";

-- DropForeignKey
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_user_id_fkey";

-- DropForeignKey
ALTER TABLE "shopping_list_items" DROP CONSTRAINT "shopping_list_items_added_by_id_fkey";

-- DropIndex
DROP INDEX "languages_locale_idx";

-- DropIndex
DROP INDEX "users_email_idx";

-- DropIndex
DROP INDEX "users_username_idx";

-- DropIndex
DROP INDEX "recipes_slug_idx";

-- DropIndex
DROP INDEX "recipes_translations_recipe_id_idx";

-- DropIndex
DROP INDEX "recipes_steps_recipe_id_idx";

-- DropIndex
DROP INDEX "recipes_steps_translations_step_id_idx";

-- DropIndex
DROP INDEX "ingredients_translations_ingredient_id_idx";

-- DropIndex
DROP INDEX "units_translations_unit_id_idx";

-- DropIndex
DROP INDEX "conversions_units_base_id_idx";

-- DropIndex
DROP INDEX "ingredients_units_ingredient_id_idx";

-- DropIndex
DROP INDEX "departments_translations_department_id_idx";

-- DropIndex
DROP INDEX "ustensils_translations_ustensil_id_idx";

-- DropIndex
DROP INDEX "tags_translations_tag_id_idx";

-- DropIndex
DROP INDEX "categories_translations_category_id_idx";

-- DropIndex
DROP INDEX "wines_translations_wine_id_idx";

-- DropIndex
DROP INDEX "recipes_wines_recipe_id_idx";

-- DropIndex
DROP INDEX "recipes_tags_recipe_id_idx";

-- DropIndex
DROP INDEX "recipes_ustensils_recipe_id_idx";

-- DropIndex
DROP INDEX "recipes_ingredients_recipe_id_idx";

-- DropIndex
DROP INDEX "reviews_user_id_idx";

-- DropIndex
DROP INDEX "favorites_user_id_idx";

-- DropIndex
DROP INDEX "households_members_household_id_idx";

-- DropIndex
DROP INDEX "households_ustensils_household_id_idx";

-- DropIndex
DROP INDEX "households_ingredients_household_id_idx";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "token_version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "recipes" ALTER COLUMN "author_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "units" ADD COLUMN     "code" VARCHAR(20);

-- AlterTable
ALTER TABLE "recipes_ingredients" DROP CONSTRAINT "recipes_ingredients_pkey",
ADD COLUMN     "id" SERIAL NOT NULL,
ADD COLUMN     "position" INTEGER,
ADD COLUMN     "section" TEXT,
ADD CONSTRAINT "recipes_ingredients_pkey" PRIMARY KEY ("id");

-- Existing ingredient lines keep the order they were saved in.
UPDATE "recipes_ingredients" AS line
SET "position" = numbered.position
FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "recipe_id" ORDER BY "id") - 1 AS position
    FROM "recipes_ingredients"
) AS numbered
WHERE line."id" = numbered."id";

ALTER TABLE "recipes_ingredients" ALTER COLUMN "position" SET NOT NULL;

-- AlterTable
ALTER TABLE "shopping_list_items" ALTER COLUMN "added_by_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "households_invitations" (
    "id" SERIAL NOT NULL,
    "household_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "invited_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "households_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "households_invitations_user_id_idx" ON "households_invitations"("user_id");

-- CreateIndex
CREATE INDEX "households_invitations_invited_by_id_idx" ON "households_invitations"("invited_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "households_invitations_household_id_user_id_key" ON "households_invitations"("household_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "units_code_key" ON "units"("code");

-- CreateIndex
CREATE UNIQUE INDEX "recipes_ingredients_recipe_id_position_key" ON "recipes_ingredients"("recipe_id", "position");

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversions_units" ADD CONSTRAINT "conversions_units_base_id_fkey" FOREIGN KEY ("base_id") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversions_units" ADD CONSTRAINT "conversions_units_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredients_units" ADD CONSTRAINT "ingredients_units_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredients_units" ADD CONSTRAINT "ingredients_units_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "households_invitations" ADD CONSTRAINT "households_invitations_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "households"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "households_invitations" ADD CONSTRAINT "households_invitations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "households_invitations" ADD CONSTRAINT "households_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_added_by_id_fkey" FOREIGN KEY ("added_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Emails are now stored in lower case. An address that would collide with
-- another account is left as it is; that account can still log in.
UPDATE "users" AS u
SET "email" = LOWER(u."email")
WHERE u."email" <> LOWER(u."email")
  AND NOT EXISTS (
    SELECT 1 FROM "users" AS other
    WHERE other."id" <> u."id" AND LOWER(other."email") = LOWER(u."email")
  );

-- A shopping list item always needs an ingredient or a label. Items left blank
-- by a deleted ingredient get a visible label so they can be spotted and removed.
UPDATE "shopping_list_items" SET "custom_label" = '?' WHERE "ingredient_id" IS NULL AND "custom_label" IS NULL;

ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_has_content"
CHECK ("ingredient_id" IS NOT NULL OR "custom_label" IS NOT NULL);
