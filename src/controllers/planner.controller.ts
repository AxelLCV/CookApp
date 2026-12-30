import { Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { RecipeFactsRepository } from "../repositories/recipeFacts.repository.js";
import { askAi } from "../services/ai.service.js";
import { PlannerService } from "../services/planner.service.js";
import { PlanSuggestionsService } from "../services/planSuggestions.service.js";
import { PlanSuppliesService } from "../services/planSupplies.service.js";
import { RecipeFactsService } from "../services/recipeFacts.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const factsRepository = new RecipeFactsRepository(prisma);
const facts = new RecipeFactsService(factsRepository);
const planner = new PlannerService(prisma, facts);
const suggestions = new PlanSuggestionsService(prisma, planner, facts, askAi);
const supplies = new PlanSuppliesService(prisma, factsRepository);

export const plannerController = {
  findPlan: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await planner.findPlan(req.user!.id));
  }),

  getTypicalWeek: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await planner.getTypicalWeek(req.validated!.params.id, req.user!.id));
  }),

  setTypicalWeek: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await planner.setTypicalWeek(req.validated!.params.id, req.validated!.body, req.user!.id));
  }),

  getMeals: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await planner.getMeals(req.validated!.params.id, req.validated!.query, req.user!));
  }),

  setHeadcount: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await planner.setHeadcount(req.validated!.params, req.validated!.body, req.user!.id));
  }),

  resetHeadcount: asyncHandler(async (req: Request, res: Response) => {
    await planner.resetHeadcount(req.validated!.params, req.user!.id);
    return res.status(204).send();
  }),

  addDish: asyncHandler(async (req: Request, res: Response) => {
    return res.status(201).json(await planner.addDish(req.validated!.params.id, req.validated!.body, req.user!));
  }),

  updateDish: asyncHandler(async (req: Request, res: Response) => {
    const { id, plannedMealId } = req.validated!.params;
    return res.status(200).json(await planner.updateDish(id, plannedMealId, req.validated!.body, req.user!));
  }),

  deleteDish: asyncHandler(async (req: Request, res: Response) => {
    const { id, plannedMealId } = req.validated!.params;
    await planner.deleteDish(id, plannedMealId, req.user!.id);
    return res.status(204).send();
  }),

  suggest: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await suggestions.suggest(req.validated!.params.id, req.validated!.body, req.user!));
  }),

  copy: asyncHandler(async (req: Request, res: Response) => {
    return res.status(201).json(await planner.copy(req.validated!.params.id, req.validated!.body, req.user!.id));
  }),

  setSharing: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await planner.setSharing(req.validated!.params.id, req.validated!.body.sharesDiet, req.user!.id));
  }),

  updateShoppingList: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await supplies.updateShoppingList(req.validated!.params.id, req.validated!.body, req.user!.id));
  }),

  suggestStockUse: asyncHandler(async (req: Request, res: Response) => {
    const { id, plannedMealId } = req.validated!.params;
    return res.status(200).json(await supplies.suggestStockUse(id, plannedMealId, req.user!.id));
  }),

  cook: asyncHandler(async (req: Request, res: Response) => {
    const { id, plannedMealId } = req.validated!.params;
    return res.status(200).json(await supplies.cook(id, plannedMealId, req.validated!.body, req.user!.id));
  }),

  uncook: asyncHandler(async (req: Request, res: Response) => {
    const { id, plannedMealId } = req.validated!.params;
    await supplies.uncook(id, plannedMealId, req.user!.id);
    return res.status(204).send();
  }),
};
