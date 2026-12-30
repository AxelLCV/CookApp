-- DropForeignKey
ALTER TABLE "recipes_steps" DROP CONSTRAINT "recipes_steps_sub_recipe_id_fkey";

-- DropForeignKey
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_recipe_id_fkey";

-- AddForeignKey
ALTER TABLE "recipes_steps" ADD CONSTRAINT "recipes_steps_sub_recipe_id_fkey" FOREIGN KEY ("sub_recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

