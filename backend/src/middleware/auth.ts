import type { NextFunction, Request, Response } from 'express';
import { verifyToken, type JwtPayload } from '../utils/crypto.js';
import { db } from '../db/database.js';
import type { UserDoc } from '../models/types.js';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: 'candidate' | 'admin';
    name: string;
  };
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const cookieToken = req.cookies?.jobpilot_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 10) {
    return cookieToken;
  }
  return null;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const decoded: JwtPayload = verifyToken(token);
    const user = await db.findById<UserDoc>('users', decoded.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Account not found or inactive' });
    }
    req.user = {
      id: user._id,
      email: user.email,
      role: user.role,
      name: user.name,
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const decoded = verifyToken(token);
    const user = await db.findById<UserDoc>('users', decoded.sub);
    if (user && user.isActive) {
      req.user = {
        id: user._id,
        email: user.email,
        role: user.role,
        name: user.name,
      };
    }
  } catch {
    // Ignore invalid optional tokens
  }
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator permission required' });
  }
  next();
}
