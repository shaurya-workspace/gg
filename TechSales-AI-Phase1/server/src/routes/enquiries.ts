import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbWrapper } from '../db/database.js';
import { ENQUIRY_STATUSES, generateEnquiriesWorkbook, type EnquiryExportRow } from '../services/excelService.js';
import { logAudit } from '../utils/audit.js';
import { normalizePhone, nowTimeIST, todayDateIST } from '../utils/phone.js';

const createEnquirySchema = z.object({
  customerName: z.string().trim().min(1, 'Customer name is required').max(100),
  phone: z.string().trim().min(8, 'Valid mobile number is required').max(25),
  customerCompanyName: z.string().trim().max(120).optional().default(''),
  productRequirement: z.string().trim().max(120).optional().default(''),
  preferredBrand: z.string().trim().max(60).optional().default(''),
  model: z.string().trim().max(80).optional().default(''),
  configuration: z.string().trim().max(250).optional().default(''),
  budget: z.string().trim().max(60).optional().default(''),
  quantity: z.number().int().positive().max(5000).optional().nullable(),
  buyingUrgency: z.enum(['High', 'Medium', 'Low']).optional().nullable(),
  status: z.enum(ENQUIRY_STATUSES).optional().default('New Enquiry'),
  assignedSalespersonId: z.string().optional().nullable(),
  nextFollowUpDate: z.string().optional().nullable(),
  conversationSummary: z.string().trim().max(1000).optional().default(''),
});

const updateEnquirySchema = z.object({
  productRequirement: z.string().trim().max(120).optional().nullable(),
  preferredBrand: z.string().trim().max(60).optional().nullable(),
  model: z.string().trim().max(80).optional().nullable(),
  configuration: z.string().trim().max(250).optional().nullable(),
  budget: z.string().trim().max(60).optional().nullable(),
  quantity: z.number().int().positive().max(5000).optional().nullable(),
  buyingUrgency: z.enum(['High', 'Medium', 'Low']).optional().nullable(),
  status: z.enum(ENQUIRY_STATUSES).optional(),
  assignedSalespersonId: z.string().optional().nullable(),
  nextFollowUpDate: z.string().optional().nullable(),
  orderValue: z.number().nonnegative().optional().nullable(),
  lostSaleReason: z.string().trim().max(300).optional().nullable(),
  needsReview: z.boolean().optional(),
  reviewReason: z.string().trim().max(300).optional().nullable(),
});

export function nextEnquiryCode(db: DbWrapper, companyId: string, dateStr: string): string {
  const compactDate = dateStr.replace(/-/g, '');
  const prefix = `ENQ-${compactDate}-`;
  const row = db.get<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM enquiries WHERE company_id = ? AND enquiry_code LIKE ?',
    [companyId, `${prefix}%`]
  );
  const seq = (row?.cnt ?? 0) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

function buildEnquiryFilterSql(companyId: string, query: Record<string, unknown>) {
  const where: string[] = ['e.company_id = ?'];
  const params: (string | number)[] = [companyId];

  if (query.scope === 'today') {
    where.push('e.enquiry_date = ?');
    params.push(todayDateIST());
  } else {
    if (typeof query.dateFrom === 'string' && query.dateFrom) {
      where.push('e.enquiry_date >= ?');
      params.push(query.dateFrom);
    }
    if (typeof query.dateTo === 'string' && query.dateTo) {
      where.push('e.enquiry_date <= ?');
      params.push(query.dateTo);
    }
  }

  if (typeof query.status === 'string' && query.status && query.status !== 'All') {
    where.push('e.status = ?');
    params.push(query.status);
  }

  if (typeof query.brand === 'string' && query.brand && query.brand !== 'All') {
    where.push('LOWER(e.preferred_brand) = LOWER(?)');
    params.push(query.brand);
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    const term = `%${query.search.trim()}%`;
    where.push(
      '(cu.name LIKE ? OR cu.phone_raw LIKE ? OR e.enquiry_code LIKE ? OR e.product_requirement LIKE ? OR e.preferred_brand LIKE ? OR e.model LIKE ?)'
    );
    params.push(term, term, term, term, term, term);
  }

  return { whereSql: where.join(' AND '), params };
}

export function createEnquiriesRouter(db: DbWrapper) {
  const router = Router();

  router.get('/', (req, res) => {
    const companyId = req.user!.companyId;
    const { whereSql, params } = buildEnquiryFilterSql(companyId, req.query as Record<string, unknown>);

    const rows = db.all(
      `SELECT e.*, cu.name as customer_name, cu.phone_raw as customer_phone, cu.company_name as customer_company_name,
              u.name as salesperson_name
       FROM enquiries e
       JOIN customers cu ON cu.id = e.customer_id
       LEFT JOIN users u ON u.id = e.assigned_salesperson_id
       WHERE ${whereSql}
       ORDER BY e.created_at DESC`,
      params
    );

    const brands = db
      .all<{ preferred_brand: string }>(
        "SELECT DISTINCT preferred_brand FROM enquiries WHERE company_id = ? AND preferred_brand IS NOT NULL AND preferred_brand != '' ORDER BY preferred_brand",
        [companyId]
      )
      .map((b) => b.preferred_brand);

    res.json({ enquiries: rows, brands });
  });

  router.get('/export', async (req, res) => {
    const companyId = req.user!.companyId;
    const { whereSql, params } = buildEnquiryFilterSql(companyId, req.query as Record<string, unknown>);

    const rows = db.all<EnquiryExportRow>(
      `SELECT e.enquiry_code, cu.name as customer_name, cu.phone_raw as customer_phone,
              cu.company_name as customer_company_name, e.enquiry_date, e.enquiry_time,
              e.product_requirement, e.preferred_brand, e.model, e.configuration,
              e.budget, e.quantity, e.conversation_summary, e.buying_urgency,
              u.name as salesperson_name, e.status, e.next_follow_up_date,
              e.last_conversation_date, e.order_value, e.lost_sale_reason
       FROM enquiries e
       JOIN customers cu ON cu.id = e.customer_id
       LEFT JOIN users u ON u.id = e.assigned_salesperson_id
       WHERE ${whereSql}
       ORDER BY e.created_at DESC`,
      params
    );

    const company = db.get<{ name: string }>('SELECT name FROM companies WHERE id = ?', [companyId]);
    const buffer = await generateEnquiriesWorkbook(rows, company?.name || 'TechSales AI');

    const scopeLabel = req.query.scope === 'today' ? 'today' : req.query.scope === 'filtered' ? 'filtered' : 'all';
    const filename = `TechSales_Enquiries_${scopeLabel}_${todayDateIST()}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  });

  router.post('/', (req, res) => {
    const parsed = createEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid enquiry data' });
      return;
    }

    const data = parsed.data;
    const { normalized, valid } = normalizePhone(data.phone);
    if (!valid) {
      res.status(400).json({ error: 'Please provide a valid mobile number (e.g., 9876543210).' });
      return;
    }

    const companyId = req.user!.companyId;
    const now = new Date().toISOString();
    const dateStr = todayDateIST();
    const timeStr = nowTimeIST();

    const result = db.transaction(() => {
      let customer = db.get<{ id: string }>(
        'SELECT id FROM customers WHERE company_id = ? AND phone_normalized = ?',
        [companyId, normalized]
      );

      if (!customer) {
        const customerId = crypto.randomUUID();
        db.run(
          `INSERT INTO customers (id, company_id, name, phone_raw, phone_normalized, company_name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [customerId, companyId, data.customerName, data.phone, normalized, data.customerCompanyName || null, now, now]
        );
        customer = { id: customerId };
      }

      const enquiryId = crypto.randomUUID();
      const enquiryCode = nextEnquiryCode(db, companyId, dateStr);

      db.run(
        `INSERT INTO enquiries (
          id, enquiry_code, company_id, customer_id, enquiry_date, enquiry_time,
          product_requirement, preferred_brand, model, configuration, budget, quantity,
          conversation_summary, buying_urgency, assigned_salesperson_id, status,
          next_follow_up_date, last_conversation_date, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          enquiryId,
          enquiryCode,
          companyId,
          customer.id,
          dateStr,
          timeStr,
          data.productRequirement || null,
          data.preferredBrand || null,
          data.model || null,
          data.configuration || null,
          data.budget || null,
          data.quantity ?? null,
          data.conversationSummary || null,
          data.buyingUrgency ?? null,
          data.assignedSalespersonId || req.user!.userId,
          data.status,
          data.nextFollowUpDate || null,
          dateStr,
          now,
          now,
        ]
      );

      if (data.nextFollowUpDate) {
        db.run(
          `INSERT INTO follow_ups (id, company_id, enquiry_id, customer_id, assigned_salesperson_id, follow_up_date, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
          [
            crypto.randomUUID(),
            companyId,
            enquiryId,
            customer.id,
            data.assignedSalespersonId || req.user!.userId,
            data.nextFollowUpDate,
            now,
            now,
          ]
        );
      }

      logAudit(db, {
        companyId,
        userId: req.user!.userId,
        action: 'ENQUIRY_CREATED',
        entityType: 'enquiry',
        entityId: enquiryId,
        details: { enquiryCode },
      });

      return { enquiryId, enquiryCode };
    });

    res.status(201).json(result);
  });

  router.patch('/:id', (req, res) => {
    const parsed = updateEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update data' });
      return;
    }

    const companyId = req.user!.companyId;
    const existing = db.get<{ id: string }>(
      'SELECT id FROM enquiries WHERE id = ? AND company_id = ?',
      [req.params.id, companyId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Enquiry not found.' });
      return;
    }

    const d = parsed.data;
    const updates: string[] = [];
    const params: (string | number | null)[] = [];

    const mapField = (col: string, val: string | number | null | undefined) => {
      if (val !== undefined) {
        updates.push(`${col} = ?`);
        params.push(val);
      }
    };

    mapField('product_requirement', d.productRequirement);
    mapField('preferred_brand', d.preferredBrand);
    mapField('model', d.model);
    mapField('configuration', d.configuration);
    mapField('budget', d.budget);
    mapField('quantity', d.quantity);
    mapField('buying_urgency', d.buyingUrgency);
    mapField('status', d.status);
    mapField('assigned_salesperson_id', d.assignedSalespersonId);
    mapField('next_follow_up_date', d.nextFollowUpDate);
    mapField('order_value', d.orderValue);
    mapField('lost_sale_reason', d.lostSaleReason);
    if (d.needsReview !== undefined) {
      updates.push('needs_review = ?');
      params.push(d.needsReview ? 1 : 0);
    }
    mapField('review_reason', d.reviewReason);

    if (updates.length === 0) {
      res.status(400).json({ error: 'No fields to update.' });
      return;
    }

    updates.push('updated_at = ?');
    params.push(new Date().toISOString());
    params.push(req.params.id, companyId);

    db.run(`UPDATE enquiries SET ${updates.join(', ')} WHERE id = ? AND company_id = ?`, params);

    logAudit(db, {
      companyId,
      userId: req.user!.userId,
      action: 'ENQUIRY_UPDATED',
      entityType: 'enquiry',
      entityId: req.params.id,
      details: d as Record<string, unknown>,
    });

    res.json({ ok: true });
  });

  return router;
}
