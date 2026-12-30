import { Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const usersController = {
  // What other users can see: never the email, diets or allergies.
  getPublicProfile: asyncHandler(async (req: Request, res: Response) => {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true, username: true, avatar: true, bio: true, createdAt: true,
        _count: { select: { recipes: { where: { isPublished: true } } } },
      },
    });
    if (!user) {
      throw new AppError(ErrorCodes.USER_NOT_FOUND);
    }
    const { _count, ...profile } = user;
    return res.status(200).json({ result: { ...profile, recipeCount: _count.recipes } });
  }),
};
