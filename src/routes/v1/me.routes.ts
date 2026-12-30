import { Router } from "express";
import { meController } from "../../controllers/me.controller.js";
import { plannerController } from "../../controllers/planner.controller.js";
import { validateRequest } from "../../middlewares/index.js";
import { cookedIdSchema, listCookedSchema, updateCookedSchema, updatePreferencesSchema } from "../../validators/me.schema.js";

const router = Router();

router.get("/preferences", meController.getPreferences);
router.patch("/preferences", validateRequest(updatePreferencesSchema), meController.updatePreferences);

// The household whose meal plan to open, or the user's own plan.
router.get("/planner", plannerController.findPlan);

router.get("/cooked", validateRequest(listCookedSchema), meController.listCooked);
router.patch("/cooked/:id", validateRequest(updateCookedSchema), meController.updateCooked);
router.delete("/cooked/:id", validateRequest(cookedIdSchema), meController.deleteCooked);

export default router;
