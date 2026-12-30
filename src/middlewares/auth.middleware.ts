import jsonwebtoken from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/prisma.js";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { getDefaultLanguageId, getLanguageOrder } from "../utils/languages.js";
import { readToken } from "../utils/tokens.js";

// Often enough for "last used", without writing on every request.
const LAST_USED_PRECISION = 60 * 60 * 1000;

const verify = (token: string) => {
  try {
    return readToken(token);
  } catch (error) {
    if (error instanceof jsonwebtoken.TokenExpiredError) {
      throw new AppError(ErrorCodes.AUTH_TOKEN_EXPIRED);
    }
    throw new AppError(ErrorCodes.AUTH_TOKEN_INVALID);
  }
};

export const authMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      throw new AppError(ErrorCodes.AUTH_HEADER_MISSING);
    }
    const token = authHeader.split(" ")[1];
    if (!token) {
      throw new AppError(ErrorCodes.AUTH_TOKEN_MISSING);
    }

    const { id, version, sessionId } = verify(token);
    // Roles come from the database, not from the token, so that a change
    // applies immediately.
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        username: true, roles: true, languageId: true, tokenVersion: true,
        sessions: { where: { id: sessionId ?? "" }, select: { lastUsedAt: true } },
      },
    });
    // Deleted account, or signed out everywhere since this token was issued.
    if (!user || user.tokenVersion !== version) {
      throw new AppError(ErrorCodes.AUTH_TOKEN_INVALID);
    }

    if (sessionId) {
      const [session] = user.sessions;
      // This device was signed out.
      if (!session) {
        throw new AppError(ErrorCodes.AUTH_TOKEN_INVALID);
      }
      if (Date.now() - session.lastUsedAt.getTime() > LAST_USED_PRECISION) {
        await prisma.userSession.updateMany({ where: { id: sessionId }, data: { lastUsedAt: new Date() } });
      }
    }

    const languageId = user.languageId ?? (await getDefaultLanguageId(prisma));
    if (languageId === null) {
      throw new AppError(ErrorCodes.USER_LANGUAGE_NOT_FOUND);
    }

    req.user = {
      id,
      sessionId,
      username: user.username,
      roles: user.roles,
      languageId,
      languageOrder: await getLanguageOrder(prisma, languageId),
    };

    next();
  } catch (error) {
    next(error);
  }
};
