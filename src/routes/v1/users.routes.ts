import { Router } from "express";
import { usersController } from "../../controllers/users.controller.js";

const router = Router();

router.get("/:id", usersController.getPublicProfile);

export default router;
