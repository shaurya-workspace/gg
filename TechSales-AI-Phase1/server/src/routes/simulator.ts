import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbWrapper } from '../db/database.js';
import { processIncomingCustomerMessage } from '../services/conversationService.js';
import { todayDateIST } from '../utils/phone.js';

const simulatorMessageSchema = z.object({
  customerName: z.string().trim().min(1, 'Customer name is required').max(100),
  phone: z.string().trim().min(8, 'Valid mobile number is required').max(25),
  message: z.string().trim().min(1, 'Message cannot be empty').max(1500),
  language: z.enum(['en', 'hi', 'hinglish']).optional().default('en'),
  conversationId: z.string().optional(),
  startNewTopic: z.boolean().optional().default(false),
});

const salespersonReplySchema = z.object({
  message: z.string().trim().min(1).max(1500),
});

export function createSimulatorRouter(db: DbWrapper) {
  const router = Router();

  router.get('/conversations', (req, res) => {
    const companyId = req.user!.companyId;
    const conversations = db.all(
      `SELECT c.id, c.customer_id, c.enquiry_id, c.language, c.escalated, c.last_message_at, c.created_at,
              cu.name as customer_name, cu.phone_raw as customer_phone,
              e.enquiry_code, e.product_requirement, e.preferred_brand, e.budget, e.status as enquiry_status, e.needs_review,
              (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message
       FROM conversations c
       JOIN customers cu ON cu.id = c.customer_id
       LEFT JOIN enquiries e ON e.id = c.enquiry_id
       WHERE c.company_id = ?
       ORDER BY c.last_message_at DESC`,
      [companyId]
    );
    res.json({ conversations });
  });

  router.get('/conversations/:id/messages', (req, res) => {
    const companyId = req.user!.companyId;
    const conv = db.get<{ id: string }>(
      'SELECT id FROM conversations WHERE id = ? AND company_id = ?',
      [req.params.id, companyId]
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const messages = db.all(
      'SELECT id, sender, content, extracted_json, created_at FROM messages WHERE conversation_id = ? AND company_id = ? ORDER BY created_at ASC',
      [req.params.id, companyId]
    );
    res.json({ messages });
  });

  router.post('/simulator/message', async (req, res) => {
    const parsed = simulatorMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid simulator input' });
      return;
    }

    try {
      const result = await processIncomingCustomerMessage(db, {
        companyId: req.user!.companyId,
        userId: req.user!.userId,
        customerName: parsed.data.customerName,
        phone: parsed.data.phone,
        message: parsed.data.message,
        language: parsed.data.language,
        conversationId: parsed.data.conversationId,
        startNewTopic: parsed.data.startNewTopic,
        source: 'simulator',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to process message' });
    }
  });

  router.post('/conversations/:id/reply', (req, res) => {
    const parsed = salespersonReplySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Reply message cannot be empty.' });
      return;
    }

    const companyId = req.user!.companyId;
    const conv = db.get<{ id: string; enquiry_id: string | null }>(
      'SELECT id, enquiry_id FROM conversations WHERE id = ? AND company_id = ?',
      [req.params.id, companyId]
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const now = new Date().toISOString();
    const dateStr = todayDateIST();
    db.transaction(() => {
      db.run(
        `INSERT INTO messages (id, company_id, conversation_id, sender, content, created_at)
         VALUES (?, ?, ?, 'salesperson', ?, ?)`,
        [crypto.randomUUID(), companyId, conv.id, parsed.data.message, now]
      );
      db.run('UPDATE conversations SET escalated = 0, last_message_at = ? WHERE id = ? AND company_id = ?', [
        now,
        conv.id,
        companyId,
      ]);
      if (conv.enquiry_id) {
        db.run('UPDATE enquiries SET last_conversation_date = ?, updated_at = ? WHERE id = ? AND company_id = ?', [
          dateStr,
          now,
          conv.enquiry_id,
          companyId,
        ]);
      }
    });

    res.json({ ok: true });
  });

  return router;
}
