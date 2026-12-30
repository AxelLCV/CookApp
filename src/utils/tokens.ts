import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const SESSION_DAYS = 60;

type TokenUser = { id: string; tokenVersion: number };

export const sessionExpiry = () => new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

export function issueToken(user: TokenUser, sessionId?: string): string {
  return jwt.sign({ id: user.id, version: user.tokenVersion, sessionId }, env.JWT_SECRET_KEY, { expiresIn: `${SESSION_DAYS}d` });
}

// Throws when the token is expired or wasn't issued by us. Tokens issued before
// versions existed count as version 0, and those issued before sessions existed
// have none, so they keep working.
export function readToken(token: string): { id: string; version: number; sessionId?: string } {
  const payload = jwt.verify(token, env.JWT_SECRET_KEY) as { id: string; version?: number; sessionId?: string };
  return { id: payload.id, version: payload.version ?? 0, sessionId: payload.sessionId };
}
