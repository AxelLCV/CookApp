import { Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { CookedService } from "../services/cooked.service.js";
import { PreferencesService } from "../services/preferences.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const preferencesService = new PreferencesService(prisma);
const cookedService = new CookedService(prisma);

export const meController = {
  getPreferences: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await preferencesService.get(req.user!.id));
  }),

  updatePreferences: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await preferencesService.update(req.user!.id, req.validated!.body));
  }),

  addCooked: asyncHandler(async (req: Request, res: Response) => {
    const { slug } = req.validated!.params;
    const result = await cookedService.add(slug, req.validated!.body, req.user!, req.user!.languageOrder);
    return res.status(201).json(result);
  }),

  listCooked: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await cookedService.getMany(req.validated!.query, req.user!));
  }),

  updateCooked: asyncHandler(async (req: Request, res: Response) => {
    return res.status(200).json(await cookedService.update(req.validated!.params.id, req.validated!.body, req.user!));
  }),

  deleteCooked: asyncHandler(async (req: Request, res: Response) => {
    await cookedService.delete(req.validated!.params.id, req.user!);
    return res.status(204).send();
  }),
};
