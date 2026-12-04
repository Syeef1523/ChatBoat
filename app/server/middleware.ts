import type { Request, Response, NextFunction } from 'express';
import { db, persistDb, syncOwnerPrivilege, type StoredUser } from './store.ts';
import { verifySignedSessionCookie } from './ws.ts';

export interface AuthenticatedRequest extends Request {
  user?: StoredUser;
  sessionId?: string;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

export function attachAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : undefined;
  const rawCookie = (req.cookies?.cb_session as string | undefined) || bearerToken;
  const sessionId = verifySignedSessionCookie(rawCookie);
  if (sessionId && db.sessions[sessionId]) {
    const session = db.sessions[sessionId];
    const user = db.users[session.uid];
    if (user) {
      if (syncOwnerPrivilege(user)) {
        void persistDb();
      }
      session.lastActiveAt = Date.now();
      req.user = user;
      req.sessionId = sessionId;
    }
  }
  next();
}

export function requireAuth(allowBanned = false) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required', code: 'UNAUTHENTICATED' });
      return;
    }
    if (!allowBanned && req.user.isBanned) {
      res.status(403).json({
        error: 'Your ChatBoat account has been suspended by a platform administrator.',
        code: 'ACCOUNT_BANNED',
      });
      return;
    }
    next();
  };
}

export function requireVerified(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHENTICATED' });
    return;
  }
  if (req.user.isBanned) {
    res.status(403).json({
      error: 'Your ChatBoat account has been suspended by a platform administrator.',
      code: 'ACCOUNT_BANNED',
    });
    return;
  }
  next();
}

export function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHENTICATED' });
    return;
  }
  if (req.user.isBanned || !req.user.isOwner) {
    res.status(403).json({
      error: 'Owner privileges are required to access this resource.',
      code: 'FORBIDDEN_OWNER_ONLY',
    });
    return;
  }
  next();
}
