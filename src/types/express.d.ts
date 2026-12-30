import { Request } from "express";

declare module "express-serve-static-core" {
  interface Request {
    validated?: {
      body?: any;
      params?: any;
      query?: any;
    };
    user?: {
      id: string;
      // Empty for tokens issued before devices were recorded.
      sessionId?: string;
      username?: string;
      roles?: string[];
      languageId: number;
      // Every language id, from the best to the worst for this user.
      languageOrder: number[];
    };
  }
}