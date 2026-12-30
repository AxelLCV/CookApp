import { Router } from "express";
import { collectionsController } from "../../controllers/collections.controller.js";
import { validateRequest } from "../../middlewares/index.js";
import { createSchema, getSchema, recipeSchema, updateSchema } from "../../validators/collections.schema.js";

const router = Router();

router.get("/", collectionsController.getMine);
router.post("/", validateRequest(createSchema), collectionsController.create);
router.patch("/:id", validateRequest(updateSchema), collectionsController.rename);
router.delete("/:id", validateRequest(getSchema), collectionsController.delete);
router.put("/:id/recipes/:slug", validateRequest(recipeSchema), collectionsController.addRecipe);
router.delete("/:id/recipes/:slug", validateRequest(recipeSchema), collectionsController.removeRecipe);

export default router;
