import type { NextFunction, Request, Response } from 'express';
import { ACCESS_REASON_HEADER } from '@wellmora/shared';
import { HttpError } from '../lib/errors';
import { prisma } from '../lib/prisma';

export type AuditAction = 'read' | 'create' | 'update' | 'delete' | 'search' | 'denied';

interface AuditOptions {
  /** e.g. "patient", "visit", "prescription", "lab_result" */
  entity: string;
  action?: AuditAction;
  /** Route param that holds the entity id (default "id"). */
  idParam?: string;
  /** Derive the id from the request or response body instead (e.g. for creates). */
  entityId?: (req: Request, body: any) => string | undefined;
  /** Staff reads must carry a reason header. Default true for reads. */
  requireReason?: boolean;
}

const methodAction = (m: string): AuditAction =>
  m === 'GET' ? 'read' : m === 'POST' ? 'create' : m === 'DELETE' ? 'delete' : 'update';

/**
 * Writes an AuditEvent for every successful read or change of a protected record:
 * who, what, when, and (for staff reads) why. The event is written before the response
 * is sent, so a client that has the data can always find the matching audit row.
 * Denied attempts (403) are written too.
 */
export function audit(opts: AuditOptions) {
  return (req: Request, res: Response, next: NextFunction) => {
    const action = opts.action ?? methodAction(req.method);
    const isRead = action === 'read';
    const staff = !!req.user && req.user.role !== 'patient';
    const rawReason = req.header(ACCESS_REASON_HEADER)?.trim();
    const reason = rawReason ? rawReason.slice(0, 200) : null;

    if (isRead && staff && (opts.requireReason ?? true) && !reason) {
      return next(
        new HttpError(400, 'REASON_REQUIRED', `Staff must send a reason for viewing this record in the ${ACCESS_REASON_HEADER} header`),
      );
    }

    // Captured now: Express resets req.params before an app-level error handler responds.
    const paramId = req.params[opts.idParam ?? 'id'] as string | undefined;
    const originalJson = res.json.bind(res);
    res.json = ((body: any) => {
      const status = res.statusCode;
      const denied = status === 403;
      if (status >= 400 && !denied) return originalJson(body);
      const entityId =
        opts.entityId?.(req, body) ?? paramId ?? body?.id ?? 'unknown';
      prisma()
        .auditEvent.create({
          data: {
            userId: req.user?.sub ?? null,
            action: denied ? 'denied' : action,
            entity: opts.entity,
            entityId: String(entityId),
            reason,
            ip: req.ip ?? null,
          },
        })
        .catch((e) => console.error('[audit] failed to write event', e))
        .finally(() => originalJson(body));
      return res;
    }) as Response['json'];
    next();
  };
}

/** Programmatic audit write for places without a matching route (logins, signalling). */
export async function writeAudit(e: { userId?: string | null; action: string; entity: string; entityId: string; reason?: string | null; ip?: string | null }) {
  await prisma().auditEvent.create({
    data: { userId: e.userId ?? null, action: e.action, entity: e.entity, entityId: e.entityId, reason: e.reason ?? null, ip: e.ip ?? null },
  });
}
