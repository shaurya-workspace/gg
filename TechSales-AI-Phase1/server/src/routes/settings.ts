import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { restoreDatabaseFromBytes, type DbWrapper } from '../db/database.js';
import { MetaWhatsAppProvider, type MetaWhatsAppConfig } from '../integrations/metaWhatsApp.js';
import { requireRole } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';
import { todayDateIST } from '../utils/phone.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['owner', 'salesperson']).default('salesperson'),
});

const updateCompanySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(25).optional(),
  pricingPolicy: z
    .object({
      allowAutoDiscount: z.boolean().optional(),
      maxSalespersonDiscountPercent: z.number().min(0).max(50).optional(),
      requireOwnerApprovalForBulk: z.boolean().optional(),
      gstIncludedInDisplay: z.boolean().optional(),
    })
    .optional(),
});

export function createSettingsRouter(getDb: () => DbWrapper, replaceDb: (newDb: DbWrapper) => void) {
  const router = Router();

  router.get('/', (req, res) => {
    const db = getDb();
    const companyId = req.user!.companyId;

    const company = db.get<{
      id: string;
      name: string;
      city: string | null;
      phone: string | null;
      email: string | null;
      pricing_policy_json: string;
      settings_json: string;
    }>('SELECT id, name, city, phone, email, pricing_policy_json, settings_json FROM companies WHERE id = ?', [companyId]);

    const parsedSettings = (() => {
      try {
        return JSON.parse(company?.settings_json || '{}') as { whatsapp?: MetaWhatsAppConfig };
      } catch {
        return {};
      }
    })();
    const wa = parsedSettings.whatsapp;
    const whatsappConfig = {
      enabled: Boolean(wa?.enabled),
      phoneNumberId: wa?.phoneNumberId || '',
      wabaId: wa?.wabaId || '',
      verifyToken: wa?.verifyToken || `techsales_${companyId.slice(0, 8)}`,
      hasAccessToken: Boolean(wa?.accessToken),
      maskedAccessToken: wa?.accessToken ? `••••${wa.accessToken.slice(-6)}` : '',
    };

    const users = db.all(
      'SELECT id, name, email, role, is_active, created_at FROM users WHERE company_id = ? ORDER BY created_at ASC',
      [companyId]
    );

    const auditLogs =
      req.user!.role === 'owner'
        ? db.all(
            `SELECT a.id, a.action, a.entity_type, a.details_json, a.created_at, u.name as user_name
             FROM audit_logs a
             LEFT JOIN users u ON u.id = a.user_id
             WHERE a.company_id = ?
             ORDER BY a.created_at DESC
             LIMIT 25`,
            [companyId]
          )
        : [];

    const integrations = [
      {
        key: 'whatsapp_api',
        name: 'Official WhatsApp Business Platform API',
        status: whatsappConfig.enabled && whatsappConfig.hasAccessToken ? 'Configured (Ready)' : 'Setup in Settings below',
        connected: whatsappConfig.enabled && whatsappConfig.hasAccessToken,
      },
      { key: 'ai_model', name: 'Live AI Language Model', status: 'Demo Rule-Based Active (Phase 1)', connected: false },
      { key: 'google_sheets', name: 'Google Sheets Live Sync', status: 'Planned (Phase 2)', connected: false },
      { key: 'ms_excel', name: 'Microsoft Excel Live Sync', status: 'Manual .xlsx Export Active', connected: false },
      { key: 'tally_vyapar', name: 'Tally / Vyapar Billing Sync', status: 'Planned (Phase 2+)', connected: false },
      { key: 'voice_notes', name: 'Voice Note Transcription', status: 'Planned (Phase 2+)', connected: false },
    ];

    res.json({
      company: company
        ? {
            ...company,
            pricingPolicy: JSON.parse(company.pricing_policy_json || '{}'),
          }
        : null,
      users,
      auditLogs,
      integrations,
      whatsappConfig,
    });
  });

  const whatsappSchema = z.object({
    enabled: z.boolean(),
    phoneNumberId: z.string().trim().max(64),
    wabaId: z.string().trim().max(64).optional().default(''),
    verifyToken: z.string().trim().min(4, 'Verify token must be at least 4 characters').max(120),
    accessToken: z.string().trim().max(512).optional(),
  });

  router.patch('/whatsapp', requireRole('owner'), (req, res) => {
    const parsed = whatsappSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid WhatsApp settings' });
      return;
    }

    const db = getDb();
    const companyId = req.user!.companyId;
    const row = db.get<{ settings_json: string }>('SELECT settings_json FROM companies WHERE id = ?', [companyId]);
    const currentSettings = (() => {
      try {
        return JSON.parse(row?.settings_json || '{}') as Record<string, unknown>;
      } catch {
        return {};
      }
    })();
    const existingWa = (currentSettings.whatsapp || {}) as Partial<MetaWhatsAppConfig>;

    const nextWa: MetaWhatsAppConfig = {
      enabled: parsed.data.enabled,
      phoneNumberId: parsed.data.phoneNumberId,
      wabaId: parsed.data.wabaId,
      verifyToken: parsed.data.verifyToken,
      accessToken:
        parsed.data.accessToken && parsed.data.accessToken.length > 0
          ? parsed.data.accessToken
          : existingWa.accessToken || '',
    };

    db.run('UPDATE companies SET settings_json = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify({ ...currentSettings, whatsapp: nextWa }),
      new Date().toISOString(),
      companyId,
    ]);

    logAudit(db, {
      companyId,
      userId: req.user!.userId,
      action: 'WHATSAPP_CONFIG_UPDATED',
      entityType: 'company',
      entityId: companyId,
      details: { enabled: nextWa.enabled, phoneNumberId: nextWa.phoneNumberId },
    });

    res.json({ ok: true });
  });

  router.post('/whatsapp/test', requireRole('owner'), async (req, res) => {
    const toPhone = typeof req.body?.toPhone === 'string' ? req.body.toPhone.trim() : '';
    if (!toPhone) {
      res.status(400).json({ error: 'Please enter your WhatsApp number (with country code, e.g. 919876543210).' });
      return;
    }

    const db = getDb();
    const companyId = req.user!.companyId;
    const row = db.get<{ name: string; settings_json: string }>(
      'SELECT name, settings_json FROM companies WHERE id = ?',
      [companyId]
    );
    const parsed = JSON.parse(row?.settings_json || '{}') as { whatsapp?: MetaWhatsAppConfig };
    const wa = parsed.whatsapp;

    if (!wa?.phoneNumberId || !wa?.accessToken) {
      res.status(400).json({ error: 'Please save your Phone Number ID and Access Token first.' });
      return;
    }

    try {
      const provider = new MetaWhatsAppProvider({ ...wa, enabled: true });
      const result = await provider.sendTemplateMessage(toPhone, 'hello_world', 'en_US');
      res.json({ ok: true, messageId: result.messageId });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Meta API test failed' });
    }
  });

  router.patch('/company', requireRole('owner'), (req, res) => {
    const parsed = updateCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company settings' });
      return;
    }

    const db = getDb();
    const companyId = req.user!.companyId;
    const existing = db.get<{ pricing_policy_json: string }>(
      'SELECT pricing_policy_json FROM companies WHERE id = ?',
      [companyId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Company not found.' });
      return;
    }

    const d = parsed.data;
    const currentPolicy = JSON.parse(existing.pricing_policy_json || '{}');
    const nextPolicy = d.pricingPolicy ? { ...currentPolicy, ...d.pricingPolicy } : currentPolicy;

    db.run(
      `UPDATE companies SET
        name = COALESCE(?, name),
        city = COALESCE(?, city),
        phone = COALESCE(?, phone),
        pricing_policy_json = ?,
        updated_at = ?
       WHERE id = ?`,
      [d.name ?? null, d.city ?? null, d.phone ?? null, JSON.stringify(nextPolicy), new Date().toISOString(), companyId]
    );

    logAudit(db, {
      companyId,
      userId: req.user!.userId,
      action: 'COMPANY_SETTINGS_UPDATED',
      entityType: 'company',
      entityId: companyId,
    });

    res.json({ ok: true });
  });

  router.post('/users', requireRole('owner'), async (req, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user data' });
      return;
    }

    const db = getDb();
    const { name, email, password, role } = parsed.data;
    const existing = db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const companyId = req.user!.companyId;

    db.run(
      `INSERT INTO users (id, company_id, name, email, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, companyId, name, email, passwordHash, role, now, now]
    );

    logAudit(db, {
      companyId,
      userId: req.user!.userId,
      action: 'TEAM_MEMBER_ADDED',
      entityType: 'user',
      entityId: id,
      details: { email, role },
    });

    res.status(201).json({ id, name, email, role });
  });

  router.patch('/users/:id/toggle', requireRole('owner'), (req, res) => {
    const db = getDb();
    const companyId = req.user!.companyId;
    const targetId = String(req.params.id);
    if (targetId === req.user!.userId) {
      res.status(400).json({ error: 'You cannot deactivate your own account.' });
      return;
    }

    const target = db.get<{ id: string; is_active: number }>(
      'SELECT id, is_active FROM users WHERE id = ? AND company_id = ?',
      [targetId, companyId]
    );
    if (!target) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }

    const nextActive = target.is_active === 1 ? 0 : 1;
    db.run('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ? AND company_id = ?', [
      nextActive,
      new Date().toISOString(),
      targetId,
      companyId,
    ]);
    res.json({ isActive: nextActive === 1 });
  });

  router.get('/backup', requireRole('owner'), (req, res) => {
    const db = getDb();
    const bytes = db.exportBytes();
    logAudit(db, {
      companyId: req.user!.companyId,
      userId: req.user!.userId,
      action: 'DATABASE_BACKUP_DOWNLOADED',
      entityType: 'system',
    });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="techsales_backup_${todayDateIST()}.sqlite"`);
    res.send(Buffer.from(bytes));
  });

  router.post('/restore', requireRole('owner'), upload.single('file'), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a .sqlite backup file.' });
      return;
    }
    try {
      const currentDb = getDb();
      const targetPath = currentDb.dbPath;
      const restored = await restoreDatabaseFromBytes(targetPath, new Uint8Array(req.file.buffer));
      replaceDb(restored);
      res.json({ ok: true, message: 'Database restored successfully.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid backup file.' });
    }
  });

  return router;
}
