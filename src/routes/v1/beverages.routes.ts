import { Router } from "express";
import { authorize, validateRequest } from "../../middlewares/index.js";
import { createSchema, getManySchema, getSchema, updateSchema, deleteSchema } from "../../validators/beverages.schema.js";
import { beveragesController } from "../../controllers/beverages.controller.js";

const router = Router();

router.post("/",authorize({allowedRoles: ["ADMIN"]}),validateRequest(createSchema),beveragesController.create);
router.get("/",validateRequest(getManySchema),beveragesController.getMany);
router.get("/:id",validateRequest(getSchema),beveragesController.get);
router.patch("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(updateSchema),beveragesController.update);
router.delete("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(deleteSchema),beveragesController.delete);
export default router;
