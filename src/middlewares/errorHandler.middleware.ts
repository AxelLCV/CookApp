// errorHandler.middleware.ts
import { Request, Response, NextFunction } from "express";
import multer from "multer";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";

const isDev = process.env.NODE_ENV === "development";

// With the @prisma/adapter-pg driver adapter, some constraint violations reach us
// as a raw DriverAdapterError instead of being wrapped into a PrismaClientKnownRequestError.
const isDriverAdapterError = (
  err: Error
): err is Error & { cause: { kind: string; code?: string; constraint?: unknown } } =>
  err.name === "DriverAdapterError" && typeof (err as any).cause === "object";

// A broken link means two different things: deleting something that is still
// used, or saving a link to something that doesn't exist.
const brokenLinkError = (req: Request, meta: object) =>
  req.method === "DELETE"
    ? new AppError(ErrorCodes.RESOURCE_IN_USE, meta)
    : new AppError(ErrorCodes.RESOURCE_NOT_FOUND, { message: "A linked item doesn't exist", ...meta });

const mapPrismaError = (err: Error, req: Request): AppError | null => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002": // Unique constraint violation
        return new AppError(ErrorCodes.RESOURCE_ALREADY_EXISTS, { fields: err.meta?.target });
      case "P2003": // Foreign key constraint violation
        return brokenLinkError(req, { field: err.meta?.field_name });
      case "P2025": // Record to update/delete not found
        return new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
      default:
        return null;
    }
  }

  if (isDriverAdapterError(err)) {
    switch (err.cause.kind) {
      case "UniqueConstraintViolation":
        return new AppError(ErrorCodes.RESOURCE_ALREADY_EXISTS, { constraint: err.cause.constraint });
      case "ForeignKeyConstraintViolation":
        return brokenLinkError(req, { constraint: err.cause.constraint });
      case "postgres":
        // Postgres raises SQLSTATE 23001 (restrict_violation) for ON DELETE/UPDATE RESTRICT,
        // which @prisma/adapter-pg does not translate into a named "kind" like it does for 23503.
        if (err.cause.code === "23001") {
          return new AppError(ErrorCodes.RESOURCE_IN_USE);
        }
        return null;
      default:
        return null;
    }
  }

  return null;
};

const mapMulterError = (err: Error): AppError | null => {
  if (!(err instanceof multer.MulterError)) return null;
  return new AppError(ErrorCodes.VALIDATION_ERROR, { message: err.message });
};

// Errors raised by Express itself, such as a body that isn't valid JSON.
const mapBadRequestError = (err: Error & { status?: number; expose?: boolean }): AppError | null => {
  if (err instanceof AppError || !err.expose || !err.status || err.status >= 500) return null;
  return new AppError({ code: ErrorCodes.VALIDATION_ERROR.code, status: err.status }, { message: err.message });
};

const logError = (err: Error | AppError, req: Request) => {
  const timestamp = new Date().toISOString();
  const prefix = `[${timestamp}] ${req.method} ${req.originalUrl}`;

  if (err instanceof AppError) {
    console.error(`❌ ${prefix} → [${err.code}] (${err.statusCode})`);
    if (err.meta) console.error("   Meta:", JSON.stringify(err.meta, null, 2));
  } else {
    console.error(`💥 ${prefix} → Unexpected error: ${err.message}`);
    console.error("   Stack:", err.stack);
  }
};

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  err = mapPrismaError(err, req) ?? mapMulterError(err) ?? mapBadRequestError(err) ?? err;

  logError(err, req);

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        ...(err.meta && { details: err.meta }),
        ...(isDev && { stack: err.stack }),
      },
    });
  }

  return res.status(500).json({
    success: false,
    error: {
      code: ErrorCodes.INTERNAL_ERROR.code,
      ...(isDev && { 
        message: err.message,
        stack: err.stack 
      }),
    },
  });
};