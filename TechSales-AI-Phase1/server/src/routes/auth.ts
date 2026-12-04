import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import type { DbWrapper } from '../db/database.js';
import { SESSION_COOKIE_NAME, signSessionToken, type AuthUser } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';

const registerCompanySchema = z.object({
  companyName: z.string().trim().min(2, 'Company name must be at least 2 characters').max(120),
  city: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().max(25).optional().default(''),
  ownerName: z.string().trim().min(2, 'Owner name must be at least 2 characters').max(100),
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export function createAuthRouter(db: DbWrapper, jwtSecret: string, requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>) {
  const router = Router();

  router.get('/setup-status', (_req, res) => {
    const row = db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM companies');
    res.json({ hasCompanies: (row?.cnt ?? 0) > 0 });
  });

  router.post('/register-company', async (req, res) => {
    const parsed = registerCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    const { companyName, city, phone, ownerName, email, password } = parsed.data;
    const existingUser = db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
    if (existingUser) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    const companyId = crypto.randomUUID();
    const userId = crypto.randomUUID();

    const defaultPricingPolicy = {
      allowAutoDiscount: false,
      maxSalespersonDiscountPercent: 0,
      requireOwnerApprovalForBulk: true,
      gstIncludedInDisplay: true,
      currency: 'INR',
      note: 'Demo assistant never quotes or negotiates final prices.',
    };

    db.transaction(() => {
      db.run(
        `INSERT INTO companies (id, name, city, phone, email, pricing_policy_json, settings_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [companyId, companyName, city, phone, email, JSON.stringify(defaultPricingPolicy), '{}', now, now]
      );
      db.run(
        `INSERT INTO users (id, company_id, name, email, password_hash, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'owner', 1, ?, ?)`,
        [userId, companyId, ownerName, email, passwordHash, now, now]
      );
      logAudit(db, {
        companyId,
        userId,
        action: 'COMPANY_REGISTERED',
        entityType: 'company',
        entityId: companyId,
        details: { companyName, ownerEmail: email },
      });
    });

    const authUser: AuthUser = {
      userId,
      companyId,
      role: 'owner',
      name: ownerName,
      email,
    };
    const token = signSessionToken(authUser, jwtSecret);
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      user: authUser,
      company: { id: companyId, name: companyName, city, phone },
    });
  });

  router.post('/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login details' });
      return;
    }

    const { email, password } = parsed.data;
    const userRow = db.get<{
      id: string;
      company_id: string;
      name: string;
      email: string;
      password_hash: string;
      role: 'owner' | 'salesperson';
      is_active: number;
    }>('SELECT id, company_id, name, email, password_hash, role, is_active FROM users WHERE email = ?', [email]);

    if (!userRow || userRow.is_active !== 1) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const company = db.get<{ id: string; name: string; city: string; phone: string }>(
      'SELECT id, name, city, phone FROM companies WHERE id = ?',
      [userRow.company_id]
    );

    const authUser: AuthUser = {
      userId: userRow.id,
      companyId: userRow.company_id,
      role: userRow.role,
      name: userRow.name,
      email: userRow.email,
    };
    const token = signSessionToken(authUser, jwtSecret);
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    logAudit(db, {
      companyId: userRow.company_id,
      userId: userRow.id,
      action: 'USER_LOGIN',
      entityType: 'user',
      entityId: userRow.id,
    });

    res.json({ user: authUser, company });
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    const company = db.get<{ id: string; name: string; city: string; phone: string }>(
      'SELECT id, name, city, phone FROM companies WHERE id = ?',
      [req.user!.companyId]
    );
    res.json({ user: req.user, company });
  });

  return router;
}
