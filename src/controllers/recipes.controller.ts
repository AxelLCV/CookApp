import { Request, Response, NextFunction } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { prisma } from "../config/prisma.js";
import { RecipeRepository } from "../repositories/recipe.repository.js";
import { RecipeFactsRepository } from "../repositories/recipeFacts.repository.js";
import { RecipeFactsService } from "../services/recipeFacts.service.js";
import { RecipesService } from "../services/recipes.service.js";
const recipesService = new RecipesService(
  new RecipeRepository(prisma),
  new RecipeFactsService(new RecipeFactsRepository(prisma))
);

export const recipesController = {
  create: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const input = req.validated!.body;
    const userId = req.user?.id as string;
    const languageId = req.user?.languageId as number;
    const result = await recipesService.create(input, { id: userId, roles: req.user?.roles }, languageId);
    return res.status(201).json(result);
  }),

  getMany: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const input = req.validated?.query;
    const result = await recipesService.getMany(input, req.user!);
    return res.status(200).json(result);
  }),

  get: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const { slug } = req.validated!.params;
    const { portions } = req.validated!.query as { portions?: number };
    const result = await recipesService.get({ slug, portions }, req.user!);
    return res.status(200).json(result);
  }),

  update: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const { slug } = req.validated!.params;
    const input = req.validated!.body;
    const languageId = req.user!.languageId as number;
    const result = await recipesService.update(slug, input, req.user!, languageId);
    return res.status(200).json(result);
  }),

  copy: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const { slug } = req.validated!.params;
    const result = await recipesService.copy(slug, req.validated!.body, req.user!, req.user!.languageId);
    return res.status(201).json(result);
  }),

  toggleFavorite: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const { slug } = req.validated!.params;
    const result = await recipesService.toggleFavorite(slug, req.user!);
    return res.status(200).json(result);
  }),

  addFavorite: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const { slug } = req.validated!.params;
    const result = await recipesService.setFavorite(slug, req.user!, true);
    return res.status(200).json(result);
  }),

  removeFavorite: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const { slug } = req.validated!.params;
    const result = await recipesService.setFavorite(slug, req.user!, false);
    return res.status(200).json(result);
  }),

  delete: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const input = req.validated!.params;
    await recipesService.delete(input);
    return res.status(204).send();
  })
};
