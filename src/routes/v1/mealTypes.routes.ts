import { Router } from "express";
import { authorize, validateRequest } from "../../middlewares/index.js";
import { createSchema, getManySchema, getSchema, updateSchema, deleteSchema } from "../../validators/mealTypes.schema.js";
import { mealTypesController } from "../../controllers/mealTypes.controller.js";

const router = Router();

router.post("/",authorize({allowedRoles: ["ADMIN"]}),validateRequest(createSchema),mealTypesController.create);
router.get("/",validateRequest(getManySchema),mealTypesController.getMany);
router.get("/:id",validateRequest(getSchema),mealTypesController.get);
router.patch("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(updateSchema),mealTypesController.update);
router.delete("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(deleteSchema),mealTypesController.delete);
export default router;
