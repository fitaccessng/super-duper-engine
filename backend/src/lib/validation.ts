import type { Request, Response, NextFunction } from "express";
import type { ZodType } from "zod";
import { HttpError } from "./http.js";

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(new HttpError(400, "Invalid request."));
      return;
    }
    req.body = result.data;
    next();
  };
}

