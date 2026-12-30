-- CreateEnum
CREATE TYPE "Allergen" AS ENUM ('GLUTEN', 'CRUSTACEANS', 'EGGS', 'FISH', 'PEANUTS', 'SOYBEANS', 'MILK', 'NUTS', 'CELERY', 'MUSTARD', 'SESAME', 'SULPHITES', 'LUPIN', 'MOLLUSCS');

-- CreateEnum
CREATE TYPE "Diet" AS ENUM ('VEGETARIAN', 'VEGAN', 'PESCATARIAN', 'NO_PORK', 'NO_ALCOHOL');

-- CreateEnum
CREATE TYPE "IngredientOrigin" AS ENUM ('PLANT', 'ANIMAL_PRODUCT', 'FISH', 'MEAT');

-- CreateEnum
CREATE TYPE "UnsuitableRecipes" AS ENUM ('FLAG', 'HIDE');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "allergies" "Allergen"[] DEFAULT ARRAY[]::"Allergen"[],
ADD COLUMN     "avatar" TEXT,
ADD COLUMN     "bio" VARCHAR(500),
ADD COLUMN     "default_household_id" TEXT,
ADD COLUMN     "default_portions" INTEGER,
ADD COLUMN     "diets" "Diet"[] DEFAULT ARRAY[]::"Diet"[],
ADD COLUMN     "email_verified_at" TIMESTAMP(3),
ADD COLUMN     "unsuitable_recipes" "UnsuitableRecipes" NOT NULL DEFAULT 'FLAG';

-- AlterTable
ALTER TABLE "recipes" ADD COLUMN     "copied_from_id" INTEGER,
ADD COLUMN     "source_name" VARCHAR(200),
ADD COLUMN     "source_url" TEXT;

-- AlterTable
ALTER TABLE "recipes_steps" ADD COLUMN     "image" TEXT,
ADD COLUMN     "timer_seconds" INTEGER;

-- AlterTable
ALTER TABLE "ingredients" ADD COLUMN     "allergens" "Allergen"[] DEFAULT ARRAY[]::"Allergen"[],
ADD COLUMN     "allergens_checked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "calories" DOUBLE PRECISION,
ADD COLUMN     "carbs" DOUBLE PRECISION,
ADD COLUMN     "contains_alcohol" BOOLEAN,
ADD COLUMN     "contains_pork" BOOLEAN,
ADD COLUMN     "fat" DOUBLE PRECISION,
ADD COLUMN     "origin" "IngredientOrigin",
ADD COLUMN     "price" DOUBLE PRECISION,
ADD COLUMN     "price_quantity" DOUBLE PRECISION,
ADD COLUMN     "price_unit_id" INTEGER,
ADD COLUMN     "protein" DOUBLE PRECISION,
ADD COLUMN     "season_months" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "recipes_ingredients" ADD COLUMN     "is_optional" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "note" VARCHAR(200);

-- CreateTable
CREATE TABLE "users_sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "device_name" VARCHAR(100),
    "user_agent" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_verifications" (
    "user_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_verifications_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "users_disliked_ingredients" (
    "user_id" TEXT NOT NULL,
    "ingredient_id" INTEGER NOT NULL,

    CONSTRAINT "users_disliked_ingredients_pkey" PRIMARY KEY ("user_id","ingredient_id")
);

-- CreateTable
CREATE TABLE "cooked_recipes" (
    "id" SERIAL NOT NULL,
    "user_id" TEXT NOT NULL,
    "recipe_id" INTEGER,
    "recipe_name" TEXT NOT NULL,
    "cooked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "portions" INTEGER,
    "note" TEXT,

    CONSTRAINT "cooked_recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections_recipes" (
    "collection_id" INTEGER NOT NULL,
    "recipe_id" INTEGER NOT NULL,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collections_recipes_pkey" PRIMARY KEY ("collection_id","recipe_id")
);

-- CreateTable
CREATE TABLE "recipes_steps_ingredients" (
    "step_id" INTEGER NOT NULL,
    "line_id" INTEGER NOT NULL,

    CONSTRAINT "recipes_steps_ingredients_pkey" PRIMARY KEY ("step_id","line_id")
);

-- CreateTable
CREATE TABLE "recipes_ingredients_substitutes" (
    "line_id" INTEGER NOT NULL,
    "ingredient_id" INTEGER NOT NULL,
    "quantity" DOUBLE PRECISION,
    "unit_id" INTEGER,

    CONSTRAINT "recipes_ingredients_substitutes_pkey" PRIMARY KEY ("line_id","ingredient_id")
);

-- CreateIndex
CREATE INDEX "users_sessions_user_id_idx" ON "users_sessions"("user_id");

-- CreateIndex
CREATE INDEX "users_disliked_ingredients_ingredient_id_idx" ON "users_disliked_ingredients"("ingredient_id");

-- CreateIndex
CREATE INDEX "cooked_recipes_user_id_cooked_at_idx" ON "cooked_recipes"("user_id", "cooked_at");

-- CreateIndex
CREATE INDEX "cooked_recipes_recipe_id_idx" ON "cooked_recipes"("recipe_id");

-- CreateIndex
CREATE UNIQUE INDEX "collections_user_id_name_key" ON "collections"("user_id", "name");

-- CreateIndex
CREATE INDEX "collections_recipes_recipe_id_idx" ON "collections_recipes"("recipe_id");

-- CreateIndex
CREATE INDEX "recipes_steps_ingredients_line_id_idx" ON "recipes_steps_ingredients"("line_id");

-- CreateIndex
CREATE INDEX "recipes_ingredients_substitutes_ingredient_id_idx" ON "recipes_ingredients_substitutes"("ingredient_id");

-- CreateIndex
CREATE INDEX "recipes_ingredients_substitutes_unit_id_idx" ON "recipes_ingredients_substitutes"("unit_id");

-- CreateIndex
CREATE INDEX "users_default_household_id_idx" ON "users"("default_household_id");

-- CreateIndex
CREATE INDEX "recipes_copied_from_id_idx" ON "recipes"("copied_from_id");

-- CreateIndex
CREATE INDEX "ingredients_price_unit_id_idx" ON "ingredients"("price_unit_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_default_household_id_fkey" FOREIGN KEY ("default_household_id") REFERENCES "households"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users_sessions" ADD CONSTRAINT "users_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_verifications" ADD CONSTRAINT "email_verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users_disliked_ingredients" ADD CONSTRAINT "users_disliked_ingredients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users_disliked_ingredients" ADD CONSTRAINT "users_disliked_ingredients_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooked_recipes" ADD CONSTRAINT "cooked_recipes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooked_recipes" ADD CONSTRAINT "cooked_recipes_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections_recipes" ADD CONSTRAINT "collections_recipes_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections_recipes" ADD CONSTRAINT "collections_recipes_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_copied_from_id_fkey" FOREIGN KEY ("copied_from_id") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes_steps_ingredients" ADD CONSTRAINT "recipes_steps_ingredients_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "recipes_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes_steps_ingredients" ADD CONSTRAINT "recipes_steps_ingredients_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "recipes_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_price_unit_id_fkey" FOREIGN KEY ("price_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes_ingredients_substitutes" ADD CONSTRAINT "recipes_ingredients_substitutes_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "recipes_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes_ingredients_substitutes" ADD CONSTRAINT "recipes_ingredients_substitutes_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes_ingredients_substitutes" ADD CONSTRAINT "recipes_ingredients_substitutes_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma can't describe
ALTER TABLE "ingredients"
  ADD CONSTRAINT "ingredients_season_months_check" CHECK ("season_months" <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]),
  ADD CONSTRAINT "ingredients_price_check" CHECK (
    ("price" IS NULL AND "price_quantity" IS NULL AND "price_unit_id" IS NULL)
    OR ("price" >= 0 AND "price_quantity" > 0 AND "price_unit_id" IS NOT NULL)
  );

ALTER TABLE "recipes_ingredients_substitutes"
  ADD CONSTRAINT "recipes_ingredients_substitutes_amount_check" CHECK (("quantity" IS NULL) = ("unit_id" IS NULL));
