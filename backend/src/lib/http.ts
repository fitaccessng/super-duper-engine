import type { Request, Response, NextFunction } from "express";
import { env } from "../config/env.js";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function requireSameOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.get("origin");
  if (!origin || origin !== env.APP_ORIGIN) {
    next(new HttpError(403, "Request origin is not allowed."));
    return;
  }
  next();
}

export function requireSafeSessionIssuanceOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.get("origin");
  const fetchSite = req.get("sec-fetch-site");
  if ((origin && origin !== env.APP_ORIGIN) || (!origin && fetchSite !== "same-origin")) {
    next(new HttpError(403, "Request origin is not allowed."));
    return;
  }
  next();
}
