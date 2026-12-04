import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { DbWrapper } from '../db/database.js';

export type UserRole = 'owner' | 'salesperson';

export interface AuthUser {
  userId: string;
  companyId: string;
  role: UserRole;
  name: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const SESSION_COOKIE_NAME = 'techsales_session';

export function signSessionToken(user: AuthUser, secret: string): string {
  return jwt.sign(user, secret, { expiresIn: '7d' });
}

export function createAuthMiddleware(db: DbWrapper, jwtSecret: string) {
  return function requireAuth(req: Request, res: Response, next: NextFunction): void {
    const token =
      req.cookies?.[SESSION_COOKIE_NAME] ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7)
        : undefined);

    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    try {
      const payload = jwt.verify(token, jwtSecret) as AuthUser;
      // Verify user still exists and is active in DB
      const dbUser = db.get<{ id: string; company_id: string; role: UserRole; name: string; email: string; is_active: number }>(
        'SELECT id, company_id, role, name, email, is_active FROM users WHERE id = ? AND company_id = ?',
        [payload.userId, payload.companyId]
      );
      if (!dbUser || dbUser.is_active !== 1) {
        res.status(401).json({ error: 'Account is inactive or no longer exists.' });
        return;
      }
      req.user = {
        userId: dbUser.id,
        companyId: dbUser.company_id,
        role: dbUser.role,
        name: dbUser.name,
        email: dbUser.email,
      };
      next();
    } catch {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }
  };
}

export function requireRole(role: UserRole) {
  return function roleGuard(req: Request, res: Response, next: NextFunction): void {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role !== role) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
