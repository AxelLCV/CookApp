import { Request, Response, NextFunction } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";

const MINUTE = 60 * 1000;

const tooManyRequests = (_req: Request, _res: Response, next: NextFunction) => {
  next(new AppError(ErrorCodes.TOO_MANY_REQUESTS));
};

const common = { standardHeaders: true, legacyHeaders: false, handler: tooManyRequests } as const;

const ipKey = (req: Request) => ipKeyGenerator(req.ip ?? "");

// Counters live in memory: they reset on restart and are per server instance,
// which is fine while the API runs as a single instance.

// Password guessing on one account. Only failed logins count, so someone who
// logs in normally never uses up attempts. Must run after validateRequest.
export const loginAccountLimiter = rateLimit({
  ...common,
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKey(req)}|${String(req.validated!.body.email).toLowerCase()}`,
});

// One address trying many accounts. Kept high because several people can share
// an address (home, school, mobile network).
export const loginIpLimiter = rateLimit({
  ...common,
  windowMs: 15 * MINUTE,
  limit: 100,
  skipSuccessfulRequests: true,
  keyGenerator: ipKey,
});

export const registerLimiter = rateLimit({
  ...common,
  windowMs: 60 * MINUTE,
  limit: 20,
  keyGenerator: ipKey,
});

export const emailLimiter = rateLimit({
  ...common,
  windowMs: 60 * MINUTE,
  limit: 5,
  skipFailedRequests: true,
  keyGenerator: (req) => req.user!.id,
});

// Someone holding a stolen session shouldn't be able to guess the password.
export const passwordLimiter = rateLimit({
  ...common,
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => req.user!.id,
});

// Each AI request costs money.
export const aiLimiter = rateLimit({
  ...common,
  windowMs: 60 * MINUTE,
  limit: 30,
  skipFailedRequests: true,
  keyGenerator: (req) => req.user!.id,
});
