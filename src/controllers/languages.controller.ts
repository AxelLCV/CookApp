import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { prisma } from "../config/prisma.js";

export const languagesController = {
  getMany: asyncHandler(async (_req: Request, res: Response) => {
    const result = await prisma.language.findMany({
      where: { isActive: true },
      select: { id: true, code: true, locale: true, nativeName: true, latinName: true, direction: true },
      orderBy: { id: "asc" },
    });
    return res.status(200).json({ result });
  }),
};
