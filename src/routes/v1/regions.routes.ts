import { Router } from "express";
import { authorize, validateRequest } from "../../middlewares/index.js";
import { createSchema, getManySchema, getSchema, updateSchema, deleteSchema } from "../../validators/regions.schema.js";
import { regionsController } from "../../controllers/regions.controller.js";

const router = Router();

router.post("/",authorize({allowedRoles: ["ADMIN"]}),validateRequest(createSchema),regionsController.create);
router.get("/",validateRequest(getManySchema),regionsController.getMany);
router.get("/:id",validateRequest(getSchema),regionsController.get);
router.patch("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(updateSchema),regionsController.update);
router.delete("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(deleteSchema),regionsController.delete);
export default router;
