import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbWrapper } from '../db/database.js';
import { logAudit } from '../utils/audit.js';
import { todayDateIST } from '../utils/phone.js';

const createFollowUpSchema = z.object({
  enquiryId: z.string().min(1),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  assignedSalespersonId: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional().default(''),
});

const updateFollowUpSchema = z.object({
  status: z.enum(['Pending', 'Completed', 'Rescheduled']).optional(),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(500).optional(),
});

export function createFollowUpsRouter(db: DbWrapper) {
  const router = Router();

  router.get('/', (req, res) => {
    const companyId = req.user!.companyId;
    const today = todayDateIST();

    const rows = db.all<{
      id: string;
      enquiry_id: string;
      customer_id: string;
      follow_up_date: string;
      status: string;
      notes: string | null;
      completed_at: string | null;
      customer_name: string;
      customer_phone: string;
      enquiry_code: string;
      product_requirement: string | null;
      enquiry_status: string;
      salesperson_name: string | null;
    }>(
      `SELECT f.id, f.enquiry_id, f.customer_id, f.follow_up_date, f.status, f.notes, f.completed_at,
              cu.name as customer_name, cu.phone_raw as customer_phone,
              e.enquiry_code, e.product_requirement, e.status as enquiry_status,
              u.name as salesperson_name
       FROM follow_ups f
       JOIN customers cu ON cu.id = f.customer_id
       JOIN enquiries e ON e.id = f.enquiry_id
       LEFT JOIN users u ON u.id = f.assigned_salesperson_id
       WHERE f.company_id = ?
       ORDER BY CASE WHEN f.status = 'Completed' THEN 1 ELSE 0 END, f.follow_up_date ASC`,
      [companyId]
    );

    const enriched = rows.map((r) => {
      const isOverdue = r.status !== 'Completed' && r.follow_up_date < today;
      const conversationHistory = db.all<{ sender: string; content: string; created_at: string }>(
        `SELECT m.sender, m.content, m.created_at
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE c.company_id = ? AND c.customer_id = ?
         ORDER BY m.created_at DESC
         LIMIT 6`,
        [companyId, r.customer_id]
      );
      return {
        ...r,
        isOverdue,
        displayStatus: isOverdue ? 'Overdue' : r.status,
        conversationHistory: conversationHistory.reverse(),
      };
    });

    res.json({ followUps: enriched });
  });

  router.post('/', (req, res) => {
    const parsed = createFollowUpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid follow-up data' });
      return;
    }

    const companyId = req.user!.companyId;
    const { enquiryId, followUpDate, assignedSalespersonId, notes } = parsed.data;

    const enquiry = db.get<{ id: string; customer_id: string }>(
      'SELECT id, customer_id FROM enquiries WHERE id = ? AND company_id = ?',
      [enquiryId, companyId]
    );
    if (!enquiry) {
      res.status(404).json({ error: 'Enquiry not found.' });
      return;
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const salespersonId = assignedSalespersonId || req.user!.userId;

    db.transaction(() => {
      db.run(
        `INSERT INTO follow_ups (id, company_id, enquiry_id, customer_id, assigned_salesperson_id, follow_up_date, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`,
        [id, companyId, enquiryId, enquiry.customer_id, salespersonId, followUpDate, notes || null, now, now]
      );
      db.run(
        "UPDATE enquiries SET next_follow_up_date = ?, status = CASE WHEN status = 'New Enquiry' THEN 'Follow-up Pending' ELSE status END, updated_at = ? WHERE id = ? AND company_id = ?",
        [followUpDate, now, enquiryId, companyId]
      );
      logAudit(db, {
        companyId,
        userId: req.user!.userId,
        action: 'FOLLOWUP_SCHEDULED',
        entityType: 'follow_up',
        entityId: id,
        details: { enquiryId, followUpDate },
      });
    });

    res.status(201).json({ id });
  });

  router.patch('/:id', (req, res) => {
    const parsed = updateFollowUpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid follow-up update' });
      return;
    }

    const companyId = req.user!.companyId;
    const existing = db.get<{ id: string; enquiry_id: string }>(
      'SELECT id, enquiry_id FROM follow_ups WHERE id = ? AND company_id = ?',
      [req.params.id, companyId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Follow-up not found.' });
      return;
    }

    const { status, followUpDate, notes } = parsed.data;
    const now = new Date().toISOString();
    const updates: string[] = ['updated_at = ?'];
    const params: (string | null)[] = [now];

    if (status) {
      updates.push('status = ?');
      params.push(status);
      if (status === 'Completed') {
        updates.push('completed_at = ?');
        params.push(now);
      }
    }
    if (followUpDate) {
      updates.push('follow_up_date = ?');
      params.push(followUpDate);
    }
    if (notes !== undefined) {
      updates.push('notes = ?');
      params.push(notes);
    }

    params.push(req.params.id, companyId);

    db.transaction(() => {
      db.run(`UPDATE follow_ups SET ${updates.join(', ')} WHERE id = ? AND company_id = ?`, params);
      if (followUpDate) {
        db.run('UPDATE enquiries SET next_follow_up_date = ?, updated_at = ? WHERE id = ? AND company_id = ?', [
          followUpDate,
          now,
          existing.enquiry_id,
          companyId,
        ]);
      }
      logAudit(db, {
        companyId,
        userId: req.user!.userId,
        action: 'FOLLOWUP_UPDATED',
        entityType: 'follow_up',
        entityId: req.params.id,
        details: { status, followUpDate },
      });
    });

    res.json({ ok: true });
  });

  // Trigger simulated auto follow-up message(s) inside the WhatsApp Simulator (Phase 1 safe: no external messages sent)
  router.post('/run-auto', (req, res) => {
    const companyId = req.user!.companyId;
    const today = todayDateIST();
    const targetFollowUpId = typeof req.body?.followUpId === 'string' ? req.body.followUpId : null;

    const dueRows = targetFollowUpId
      ? db.all<{
          id: string;
          enquiry_id: string;
          customer_id: string;
          customer_name: string;
          enquiry_code: string;
          product_requirement: string | null;
        }>(
          `SELECT f.id, f.enquiry_id, f.customer_id, cu.name as customer_name, e.enquiry_code, e.product_requirement
           FROM follow_ups f
           JOIN customers cu ON cu.id = f.customer_id
           JOIN enquiries e ON e.id = f.enquiry_id
           WHERE f.company_id = ? AND f.id = ? AND f.status IN ('Pending', 'Rescheduled')`,
          [companyId, targetFollowUpId]
        )
      : db.all<{
          id: string;
          enquiry_id: string;
          customer_id: string;
          customer_name: string;
          enquiry_code: string;
          product_requirement: string | null;
        }>(
          `SELECT f.id, f.enquiry_id, f.customer_id, cu.name as customer_name, e.enquiry_code, e.product_requirement
           FROM follow_ups f
           JOIN customers cu ON cu.id = f.customer_id
           JOIN enquiries e ON e.id = f.enquiry_id
           WHERE f.company_id = ? AND f.status IN ('Pending', 'Rescheduled') AND f.follow_up_date <= ?`,
          [companyId, today]
        );

    const now = new Date().toISOString();
    let sentCount = 0;

    db.transaction(() => {
      for (const row of dueRows) {
        let conv = db.get<{ id: string }>(
          'SELECT id FROM conversations WHERE company_id = ? AND customer_id = ? ORDER BY last_message_at DESC LIMIT 1',
          [companyId, row.customer_id]
        );
        if (!conv) {
          const convId = crypto.randomUUID();
          db.run(
            `INSERT INTO conversations (id, company_id, customer_id, enquiry_id, language, state_json, escalated, last_message_at, created_at)
             VALUES (?, ?, ?, ?, 'hinglish', '{}', 0, ?, ?)`,
            [convId, companyId, row.customer_id, row.enquiry_id, now, now]
          );
          conv = { id: convId };
        }

        const msgText = `[Simulated Auto Follow-up] Namaste ${row.customer_name}! Aapki ${row.product_requirement || 'computer'} enquiry (${row.enquiry_code}) ke liye follow-up reminder: kya aap quotation ya demo dekhna chahenge?`;
        const meta = JSON.stringify({ quickReplies: ['Yes, send quote', 'Talk to Sales'] });

        db.run(
          `INSERT INTO messages (id, company_id, conversation_id, sender, content, extracted_json, created_at)
           VALUES (?, ?, ?, 'assistant', ?, ?, ?)`,
          [crypto.randomUUID(), companyId, conv.id, msgText, meta, now]
        );
        db.run('UPDATE conversations SET last_message_at = ? WHERE id = ? AND company_id = ?', [now, conv.id, companyId]);
        db.run('UPDATE enquiries SET last_conversation_date = ?, updated_at = ? WHERE id = ? AND company_id = ?', [
          today,
          now,
          row.enquiry_id,
          companyId,
        ]);
        sentCount++;
      }

      if (sentCount > 0) {
        logAudit(db, {
          companyId,
          userId: req.user!.userId,
          action: 'SIMULATED_AUTO_FOLLOWUP_SENT',
          entityType: 'follow_up',
          details: { sentCount },
        });
      }
    });

    res.json({ sentCount });
  });

  return router;
}
