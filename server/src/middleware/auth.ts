import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AuthService } from '../services/authService.js';
import { PublicUser, UserRole } from '../types/index.js';

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser;
    }
  }
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.[env.cookieName];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

export function createRequireAuth(authService: AuthService) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = extractToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const user = await authService.verifyToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }
    req.user = user;
    next();
  };
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: 'Access denied. Your role does not have permission to access the Campaign Planner.',
      });
      return;
    }
    next();
  };
}
