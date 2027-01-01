import { Router } from "express";
import { prisma } from "../../config/prisma.js";
import { authorize, validateRequest } from "../../middlewares/index.js";
import { createSchema, getManySchema, getSchema, getDetailSchema, updateSchema, deleteSchema, copySchema } from "../../validators/recipes.schema.js";
import { upsertSchema as upsertReviewSchema, getManySchema as getManyReviewsSchema, deleteSchema as deleteReviewSchema, moderateSchema as moderateReviewSchema } from "../../validators/reviews.schema.js";
import { recipesController } from "../../controllers/recipes.controller.js";
import { meController } from "../../controllers/me.controller.js";
import { addCookedSchema } from "../../validators/me.schema.js";
import { reviewsController } from "../../controllers/reviews.controller.js";

const router = Router();

router.post("/",authorize({allowedRoles: ["USER", "ADMIN"]}),validateRequest(createSchema),recipesController.create);
router.get("/",validateRequest(getManySchema),recipesController.getMany);
router.get("/:slug",validateRequest(getDetailSchema),recipesController.get);
router.post("/:slug/copy",validateRequest(copySchema),recipesController.copy);
router.post("/:slug/favorite",validateRequest(getSchema),recipesController.toggleFavorite);
router.put("/:slug/favorite",validateRequest(getSchema),recipesController.addFavorite);
router.delete("/:slug/favorite",validateRequest(getSchema),recipesController.removeFavorite);
router.post("/:slug/cooked",validateRequest(addCookedSchema),meController.addCooked);
router.get("/:slug/reviews",validateRequest(getManyReviewsSchema),reviewsController.getMany);
router.post("/:slug/reviews",validateRequest(upsertReviewSchema),reviewsController.upsert);
router.delete("/:slug/reviews",validateRequest(deleteReviewSchema),reviewsController.deleteMine);
router.delete("/:slug/reviews/:userId",authorize({allowedRoles: ["ADMIN"]}),validateRequest(moderateReviewSchema),reviewsController.moderate);
router.patch("/:slug",authorize({allowedRoles: ["ADMIN"], model: prisma.recipe, ownerField: "authorId", idParam: "slug"}),validateRequest(updateSchema),recipesController.update);
router.delete("/:slug",authorize({allowedRoles: ["ADMIN"], model: prisma.recipe, ownerField: "authorId", idParam: "slug"}),validateRequest(deleteSchema),recipesController.delete);
export default router;