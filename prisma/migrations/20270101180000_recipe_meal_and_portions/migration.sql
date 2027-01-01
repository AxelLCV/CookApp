-- AlterTable
ALTER TABLE "recipes" ADD COLUMN     "is_complete_meal" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "is_divisible" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "recipes_steps" ADD COLUMN     "sub_recipe_portions" INTEGER;
