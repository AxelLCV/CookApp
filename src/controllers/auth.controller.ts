import { Request, Response, NextFunction } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { prisma } from "../config/prisma.js";
import { UserRepository } from "../repositories/user.repository.js";
import { AuthService } from "../services/auth.service.js";
import { EmailVerificationService } from "../services/emailVerification.service.js";
const authService = new AuthService(new UserRepository(prisma));
const emailVerificationService = new EmailVerificationService(prisma);

const deviceOf = (req: Request) => ({ deviceName: req.validated!.body.deviceName, userAgent: req.get("user-agent") });

export const authController = {
  register: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const input = req.validated!.body;
    const result = await authService.register(input, deviceOf(req));
    return res.status(201).json(result);
  }),

  login: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const input = req.validated!.body;
    const result = await authService.login(input, deviceOf(req));
    return res.status(200).json(result);
  }),

  userInfo: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.user?.id as string;
    const result = await authService.userInfo(userId);
    return res.status(200).json(result);
  }),

  updateProfile: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const result = await authService.updateProfile(req.user!.id, req.validated!.body);
    return res.status(200).json(result);
  }),

  changePassword: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const result = await authService.changePassword(req.user!.id, req.validated!.body, deviceOf(req));
    return res.status(200).json(result);
  }),

  logoutEverywhere: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    await authService.logoutEverywhere(req.user!.id);
    return res.status(204).send();
  }),

  // Tokens issued before devices were recorded have no session to end: the app
  // simply forgets them.
  logout: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    if (req.user!.sessionId) {
      await authService.endSession(req.user!.id, req.user!.sessionId);
    }
    return res.status(204).send();
  }),

  listSessions: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const result = await authService.listSessions(req.user!.id, req.user!.sessionId);
    return res.status(200).json(result);
  }),

  endSession: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    await authService.endSession(req.user!.id, req.validated!.params.id);
    return res.status(204).send();
  }),

  sendEmailCode: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const result = await emailVerificationService.sendCode(req.user!.id);
    return res.status(200).json(result);
  }),

  confirmEmail: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const result = await emailVerificationService.confirm(req.user!.id, req.validated!.body.code);
    return res.status(200).json(result);
  }),

  deleteAccount: asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    await authService.deleteAccount(req.user!.id, req.validated!.body.password);
    return res.status(204).send();
  })
};
