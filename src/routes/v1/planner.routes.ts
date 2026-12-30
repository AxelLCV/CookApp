import { Router } from "express";
import { plannerController } from "../../controllers/planner.controller.js";
import { validateRequest } from "../../middlewares/index.js";
import { aiLimiter } from "../../middlewares/rateLimit.middleware.js";
import {
  addDishSchema, cookSchema, copySchema, headcountSchema, householdSchema, mealSchema, plannedMealSchema,
  rangeBodySchema, rangeQuerySchema, sharingSchema, suggestSchema, typicalWeekSchema, updateDishSchema,
} from "../../validators/planner.schema.js";

// Mounted on /households, next to the routes of households.routes.ts.
const router = Router();

router.get("/:id/typical-week", validateRequest(householdSchema), plannerController.getTypicalWeek);
router.put("/:id/typical-week", validateRequest(typicalWeekSchema), plannerController.setTypicalWeek);

router.get("/:id/meals", validateRequest(rangeQuerySchema), plannerController.getMeals);
router.put("/:id/meals/:date/:mealTypeId", validateRequest(headcountSchema), plannerController.setHeadcount);
router.delete("/:id/meals/:date/:mealTypeId", validateRequest(mealSchema), plannerController.resetHeadcount);

router.post("/:id/planned-meals", validateRequest(addDishSchema), plannerController.addDish);
router.post("/:id/planned-meals/copy", validateRequest(copySchema), plannerController.copy);
router.patch("/:id/planned-meals/:plannedMealId", validateRequest(updateDishSchema), plannerController.updateDish);
router.delete("/:id/planned-meals/:plannedMealId", validateRequest(plannedMealSchema), plannerController.deleteDish);
router.post("/:id/meals/suggestions", aiLimiter, validateRequest(suggestSchema), plannerController.suggest);

router.get("/:id/planned-meals/:plannedMealId/stock-use", validateRequest(plannedMealSchema), plannerController.suggestStockUse);
router.post("/:id/planned-meals/:plannedMealId/cooked", validateRequest(cookSchema), plannerController.cook);
router.delete("/:id/planned-meals/:plannedMealId/cooked", validateRequest(plannedMealSchema), plannerController.uncook);

router.post("/:id/shopping-list/from-plan", validateRequest(rangeBodySchema), plannerController.updateShoppingList);
router.patch("/:id/sharing", validateRequest(sharingSchema), plannerController.setSharing);

export default router;
