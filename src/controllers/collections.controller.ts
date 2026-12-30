import { Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { CollectionsService } from "../services/collections.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const collectionsService = new CollectionsService(prisma);

export const collectionsController = {
  getMine: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await collectionsService.getMine(req.user!));
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    return res.status(201).json(await collectionsService.create(req.validated!.body.name, req.user!.id));
  }),

  rename: asyncHandler(async (req: Request, res: Response) => {
    const { params, body } = req.validated!;
    return res.status(200).json(await collectionsService.rename(params.id, body.name, req.user!.id));
  }),

  delete: asyncHandler(async (req: Request, res: Response) => {
    await collectionsService.delete(req.validated!.params.id, req.user!.id);
    return res.status(204).send();
  }),

  addRecipe: asyncHandler(async (req: Request, res: Response) => {
    const { id, slug } = req.validated!.params;
    await collectionsService.addRecipe(id, slug, req.user!);
    return res.status(204).send();
  }),

  removeRecipe: asyncHandler(async (req: Request, res: Response) => {
    const { id, slug } = req.validated!.params;
    await collectionsService.removeRecipe(id, slug, req.user!);
    return res.status(204).send();
  }),
};
