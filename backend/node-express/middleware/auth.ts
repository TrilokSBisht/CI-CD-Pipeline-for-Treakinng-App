import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../../database/index.ts';
import { users } from '../../../database/schema.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: string;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const uid = decoded.uid;
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name ?? email.split('@')[0] ?? 'Trekker';

  const configuredAdminEmail = (process.env['ADMIN_EMAIL'] ?? '').trim().toLowerCase();

  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const row = existing[0]!;
      let role = row.role;
      if (configuredAdminEmail && email === configuredAdminEmail && role !== 'admin') {
        const updated = await db
          .update(users)
          .set({ role: 'admin', email, updatedAt: new Date() })
          .where(eq(users.id, row.id))
          .returning();
        return updated[0]!;
      }
      return row;
    }

    const adminCountResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'admin'));
    const adminCount = adminCountResult[0]?.count ?? 0;

    const shouldBeAdmin =
      (configuredAdminEmail !== '' && email === configuredAdminEmail) ||
      (configuredAdminEmail === '' && adminCount === 0);

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: displayName,
        phone: '',
        role: shouldBeAdmin ? 'admin' : 'customer',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    return inserted[0]!;
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Authentication service temporarily unavailable.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to access this resource.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    return;
  }

  try {
    req.firebaseUser = decoded;
    req.dbUser = await syncFirebaseUser(decoded);
    next();
  } catch (error) {
    console.error('Auth DB sync error:', error);
    res.status(503).json({
      error: 'Database is not reachable right now. On localhost, verify SQL_HOST, SQL_USER, SQL_PASSWORD, and SQL_DB_NAME in .env.',
    });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await syncFirebaseUser(decoded);
  } catch {
    // Proceed anonymously when optional token is invalid
  }
  next();
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.dbUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin privileges required.' });
    return;
  }
  next();
};
