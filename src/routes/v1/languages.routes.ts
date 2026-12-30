import { Router } from "express";
import { languagesController } from "../../controllers/languages.controller.js";

const router = Router();

router.get("/", languagesController.getMany);

export default router;
