import { Router } from 'express';
import type { DbWrapper } from '../db/database.js';
import { todayDateIST } from '../utils/phone.js';

export function createDashboardRouter(db: DbWrapper) {
  const router = Router();

  router.get('/', (req, res) => {
    const companyId = req.user!.companyId;
    const today = todayDateIST();

    const todaysEnquiries =
      db.get<{ cnt: number }>(
        'SELECT COUNT(*) as cnt FROM enquiries WHERE company_id = ? AND enquiry_date = ?',
        [companyId, today]
      )?.cnt ?? 0;

    const newCustomersToday =
      db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM customers WHERE company_id = ? AND substr(created_at, 1, 10) = ?",
        [companyId, today]
      )?.cnt ?? 0;

    const totalCustomers =
      db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM customers WHERE company_id = ?', [companyId])?.cnt ?? 0;

    const hotLeads =
      db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM enquiries WHERE company_id = ? AND status = 'Hot Lead'",
        [companyId]
      )?.cnt ?? 0;

    const pendingFollowUps =
      db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM follow_ups WHERE company_id = ? AND status IN ('Pending', 'Rescheduled')",
        [companyId]
      )?.cnt ?? 0;

    const overdueFollowUpsCount =
      db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM follow_ups WHERE company_id = ? AND status IN ('Pending', 'Rescheduled') AND follow_up_date < ?",
        [companyId, today]
      )?.cnt ?? 0;

    const convertedCustomers =
      db.get<{ cnt: number }>(
        "SELECT COUNT(DISTINCT customer_id) as cnt FROM enquiries WHERE company_id = ? AND status = 'Converted'",
        [companyId]
      )?.cnt ?? 0;

    const recentConversations = db.all(
      `SELECT c.id, c.language, c.escalated, c.last_message_at,
              cu.name as customer_name, cu.phone_raw as customer_phone,
              e.enquiry_code, e.product_requirement, e.status as enquiry_status,
              (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message
       FROM conversations c
       JOIN customers cu ON cu.id = c.customer_id
       LEFT JOIN enquiries e ON e.id = c.enquiry_id
       WHERE c.company_id = ?
       ORDER BY c.last_message_at DESC
       LIMIT 5`,
      [companyId]
    );

    const overdueFollowUps = db.all(
      `SELECT f.id, f.follow_up_date, f.notes, cu.name as customer_name, cu.phone_raw as customer_phone,
              e.id as enquiry_id, e.enquiry_code, e.product_requirement
       FROM follow_ups f
       JOIN customers cu ON cu.id = f.customer_id
       JOIN enquiries e ON e.id = f.enquiry_id
       WHERE f.company_id = ? AND f.status IN ('Pending', 'Rescheduled') AND f.follow_up_date < ?
       ORDER BY f.follow_up_date ASC
       LIMIT 10`,
      [companyId, today]
    );

    const attentionEnquiries = db.all(
      `SELECT e.id, e.enquiry_code, e.product_requirement, e.preferred_brand, e.budget, e.status,
              e.needs_review, e.review_reason, e.buying_urgency,
              cu.name as customer_name, cu.phone_raw as customer_phone
       FROM enquiries e
       JOIN customers cu ON cu.id = e.customer_id
       WHERE e.company_id = ?
         AND (e.needs_review = 1 OR e.status = 'Hot Lead')
         AND e.status NOT IN ('Converted', 'Lost Lead')
       ORDER BY e.needs_review DESC, e.updated_at DESC
       LIMIT 10`,
      [companyId]
    );

    res.json({
      metrics: {
        todaysEnquiries,
        newCustomersToday,
        totalCustomers,
        hotLeads,
        pendingFollowUps,
        overdueFollowUpsCount,
        convertedCustomers,
      },
      recentConversations,
      actionRequired: {
        overdueFollowUps,
        attentionEnquiries,
      },
    });
  });

  return router;
}
