import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';

/** Zod validation for bodies. Replaces req.body with the parsed (and defaulted) value. */
export function validateBody<S extends ZodTypeAny>(schema: S) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return next(parsed.error);
    req.body = parsed.data;
    next();
  };
}

/** Zod validation for query strings. Express 5 makes req.query read-only, so the result goes on res.locals. */
export function validateQuery<S extends ZodTypeAny>(schema: S) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query ?? {});
    if (!parsed.success) return next(parsed.error);
    res.locals.query = parsed.data;
    next();
  };
}

export const q = <S extends ZodTypeAny>(res: Response, _schema: S) => res.locals.query as z.infer<S>;
