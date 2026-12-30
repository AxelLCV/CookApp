import { Router } from "express";
import { authorize, validateRequest } from "../../middlewares/index.js";
import { createSchema, getManySchema, getSchema, updateSchema, deleteSchema } from "../../validators/beverageCategories.schema.js";
import { beverageCategoriesController } from "../../controllers/beverageCategories.controller.js";

const router = Router();

router.post("/",authorize({allowedRoles: ["ADMIN"]}),validateRequest(createSchema),beverageCategoriesController.create);
router.get("/",validateRequest(getManySchema),beverageCategoriesController.getMany);
router.get("/:id",validateRequest(getSchema),beverageCategoriesController.get);
router.patch("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(updateSchema),beverageCategoriesController.update);
router.delete("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(deleteSchema),beverageCategoriesController.delete);
export default router;
