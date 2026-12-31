import { Router } from "express";
import { authorize, validateRequest } from "../../middlewares/index.js";
import { createSchema, getManySchema, getSchema, updateSchema, deleteSchema } from "../../validators/countries.schema.js";
import { countriesController } from "../../controllers/countries.controller.js";

const router = Router();

router.post("/",authorize({allowedRoles: ["ADMIN"]}),validateRequest(createSchema),countriesController.create);
router.get("/",validateRequest(getManySchema),countriesController.getMany);
router.get("/:id",validateRequest(getSchema),countriesController.get);
router.patch("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(updateSchema),countriesController.update);
router.delete("/:id",authorize({allowedRoles: ["ADMIN"]}),validateRequest(deleteSchema),countriesController.delete);
export default router;
