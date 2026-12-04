import crypto from 'node:crypto';
import type { DbWrapper } from '../db/database.js';
import type { SupportedLanguage } from '../integrations/interfaces.js';
import { nextEnquiryCode } from '../routes/enquiries.js';
import { demoAssistant } from './demoAssistant.js';
import { logAudit } from '../utils/audit.js';
import { normalizePhone, nowTimeIST, todayDateIST } from '../utils/phone.js';

export interface ProcessMessageInput {
  companyId: string;
  userId?: string | null;
  customerName: string;
  phone: string;
  message: string;
  language?: SupportedLanguage;
  conversationId?: string;
  startNewTopic?: boolean;
  source?: 'simulator' | 'whatsapp_webhook';
}

export async function processIncomingCustomerMessage(db: DbWrapper, input: ProcessMessageInput) {
  const { normalized, valid } = normalizePhone(input.phone);
  if (!valid) {
    throw new Error('Please enter a valid 10-digit Indian mobile number (e.g., 9876543210).');
  }

  const companyId = input.companyId;
  const company = db.get<{ id: string; name: string }>('SELECT id, name FROM companies WHERE id = ?', [companyId]);
  const now = new Date().toISOString();
  const dateStr = todayDateIST();
  const timeStr = nowTimeIST();

  // 1. Find or create customer (normalized phone prevents duplicates per company)
  let customer = db.get<{ id: string; name: string }>(
    'SELECT id, name FROM customers WHERE company_id = ? AND phone_normalized = ?',
    [companyId, normalized]
  );
  if (!customer) {
    const custId = crypto.randomUUID();
    db.run(
      `INSERT INTO customers (id, company_id, name, phone_raw, phone_normalized, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [custId, companyId, input.customerName, input.phone, normalized, now, now]
    );
    customer = { id: custId, name: input.customerName };
  }

  // 2. Find or create conversation
  let conversation = input.conversationId
    ? db.get<{ id: string; enquiry_id: string | null; language: SupportedLanguage; state_json: string }>(
        'SELECT id, enquiry_id, language, state_json FROM conversations WHERE id = ? AND company_id = ?',
        [input.conversationId, companyId]
      )
    : db.get<{ id: string; enquiry_id: string | null; language: SupportedLanguage; state_json: string }>(
        'SELECT id, enquiry_id, language, state_json FROM conversations WHERE company_id = ? AND customer_id = ? ORDER BY last_message_at DESC LIMIT 1',
        [companyId, customer.id]
      );

  if (!conversation) {
    const convId = crypto.randomUUID();
    const initialLang = input.language || 'en';
    db.run(
      `INSERT INTO conversations (id, company_id, customer_id, enquiry_id, language, state_json, escalated, last_message_at, created_at)
       VALUES (?, ?, ?, NULL, ?, '{}', 0, ?, ?)`,
      [convId, companyId, customer.id, initialLang, now, now]
    );
    conversation = { id: convId, enquiry_id: null, language: initialLang, state_json: '{}' };
  }

  const history = db.all<{ sender: 'customer' | 'assistant' | 'salesperson'; content: string }>(
    'SELECT sender, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
    [conversation.id]
  );

  const parsedState = (() => {
    try {
      return input.startNewTopic ? {} : JSON.parse(conversation.state_json || '{}');
    } catch {
      return {};
    }
  })();

  const availableProducts = db.all<{
    name: string;
    brand: string;
    model: string;
    category: string;
    specifications: string | null;
    selling_price: number;
    stock_quantity: number;
    availability: string;
  }>(
    'SELECT name, brand, model, category, specifications, selling_price, stock_quantity, availability FROM products WHERE company_id = ? AND is_archived = 0 AND stock_quantity > 0 ORDER BY updated_at DESC',
    [companyId]
  );

  // 3. Process message with modular Demo Assistant
  const reply = await demoAssistant.processMessage(input.message, {
    companyId,
    companyName: company?.name || 'TechSales AI',
    language: input.language || conversation.language || 'en',
    customerName: customer.name,
    conversationHistory: [...history, { sender: 'customer', content: input.message }],
    currentState: parsedState,
    availableProducts,
  });

  // 4. Persist messages & create/update enquiry transactionally
  return db.transaction(() => {
    const custMsgId = crypto.randomUUID();
    db.run(
      `INSERT INTO messages (id, company_id, conversation_id, sender, content, extracted_json, created_at)
       VALUES (?, ?, ?, 'customer', ?, ?, ?)`,
      [custMsgId, companyId, conversation!.id, input.message, JSON.stringify(reply.extracted), now]
    );

    let targetEnquiryId = conversation!.enquiry_id;
    let targetEnquiryCode: string | null = null;
    let flaggedForReview = false;

    const openEnquiries = db.all<{
      id: string;
      enquiry_code: string;
      product_requirement: string | null;
      preferred_brand: string | null;
      model: string | null;
      configuration: string | null;
      budget: string | null;
      quantity: number | null;
      buying_urgency: string | null;
    }>(
      "SELECT id, enquiry_code, product_requirement, preferred_brand, model, configuration, budget, quantity, buying_urgency FROM enquiries WHERE company_id = ? AND customer_id = ? AND status NOT IN ('Converted', 'Lost Lead') ORDER BY updated_at DESC",
      [companyId, customer!.id]
    );

    const currentEnquiry = targetEnquiryId
      ? openEnquiries.find((e) => e.id === targetEnquiryId)
      : openEnquiries[0];

    const ext = reply.extracted;
    const hasNewProductCategory =
      Boolean(ext.productRequirement) &&
      Boolean(currentEnquiry?.product_requirement) &&
      ext.productRequirement!.toLowerCase() !== currentEnquiry!.product_requirement!.toLowerCase();

    const hasAnyUpdateField = Boolean(
      ext.productRequirement || ext.preferredBrand || ext.model || ext.configuration || ext.budget || ext.quantity
    );

    if (openEnquiries.length >= 2 && !ext.productRequirement && hasAnyUpdateField && !input.startNewTopic) {
      flaggedForReview = true;
      if (currentEnquiry) {
        db.run(
          'UPDATE enquiries SET needs_review = 1, review_reason = ?, last_conversation_date = ?, updated_at = ? WHERE id = ? AND company_id = ?',
          [
            'Multiple open enquiries exist; customer update did not specify which product.',
            dateStr,
            now,
            currentEnquiry.id,
            companyId,
          ]
        );
        targetEnquiryId = currentEnquiry.id;
        targetEnquiryCode = currentEnquiry.enquiry_code;
      }
    } else if (!currentEnquiry || input.startNewTopic || hasNewProductCategory) {
      targetEnquiryId = crypto.randomUUID();
      targetEnquiryCode = nextEnquiryCode(db, companyId, dateStr);
      const initialStatus = ext.buyingUrgency === 'High' ? 'Hot Lead' : 'New Enquiry';
      const summaryParts = [
        ext.productRequirement,
        ext.preferredBrand,
        ext.model,
        ext.configuration,
        ext.budget ? `Budget: ${ext.budget}` : null,
        ext.quantity ? `Qty: ${ext.quantity}` : null,
      ].filter(Boolean);

      db.run(
        `INSERT INTO enquiries (
          id, enquiry_code, company_id, customer_id, enquiry_date, enquiry_time,
          product_requirement, preferred_brand, model, configuration, budget, quantity,
          conversation_summary, buying_urgency, assigned_salesperson_id, status,
          last_conversation_date, needs_review, review_reason, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          targetEnquiryId,
          targetEnquiryCode,
          companyId,
          customer!.id,
          dateStr,
          timeStr,
          ext.productRequirement || null,
          ext.preferredBrand || null,
          ext.model || null,
          ext.configuration || null,
          ext.budget || null,
          ext.quantity ?? null,
          summaryParts.length > 0 ? summaryParts.join(' | ') : input.message.slice(0, 180),
          ext.buyingUrgency || null,
          input.userId ?? null,
          initialStatus,
          dateStr,
          ext.escalateToSalesperson ? 1 : 0,
          ext.escalateToSalesperson ? ext.escalationReason || 'Escalated from assistant' : null,
          now,
          now,
        ]
      );
    } else {
      targetEnquiryId = currentEnquiry.id;
      targetEnquiryCode = currentEnquiry.enquiry_code;
      const mergedProduct = ext.productRequirement || currentEnquiry.product_requirement;
      const mergedBrand = ext.preferredBrand || currentEnquiry.preferred_brand;
      const mergedModel = ext.model || currentEnquiry.model;
      const mergedConfig = ext.configuration
        ? currentEnquiry.configuration && !currentEnquiry.configuration.includes(ext.configuration)
          ? `${currentEnquiry.configuration}, ${ext.configuration}`
          : ext.configuration
        : currentEnquiry.configuration;
      const mergedBudget = ext.budget || currentEnquiry.budget;
      const mergedQty = ext.quantity ?? currentEnquiry.quantity;
      const mergedUrgency = ext.buyingUrgency || currentEnquiry.buying_urgency;

      const summaryParts = [
        mergedProduct,
        mergedBrand,
        mergedModel,
        mergedConfig,
        mergedBudget ? `Budget: ${mergedBudget}` : null,
        mergedQty ? `Qty: ${mergedQty}` : null,
      ].filter(Boolean);

      db.run(
        `UPDATE enquiries SET
          product_requirement = ?,
          preferred_brand = ?,
          model = ?,
          configuration = ?,
          budget = ?,
          quantity = ?,
          buying_urgency = ?,
          conversation_summary = ?,
          status = CASE WHEN ? = 'High' AND status = 'New Enquiry' THEN 'Hot Lead' ELSE status END,
          needs_review = CASE WHEN ? = 1 THEN 1 ELSE needs_review END,
          review_reason = COALESCE(?, review_reason),
          last_conversation_date = ?,
          updated_at = ?
        WHERE id = ? AND company_id = ?`,
        [
          mergedProduct,
          mergedBrand,
          mergedModel,
          mergedConfig,
          mergedBudget,
          mergedQty,
          mergedUrgency,
          summaryParts.length > 0 ? summaryParts.join(' | ') : input.message.slice(0, 180),
          mergedUrgency || '',
          ext.escalateToSalesperson ? 1 : 0,
          ext.escalateToSalesperson ? ext.escalationReason || 'Escalated from assistant' : null,
          dateStr,
          now,
          targetEnquiryId,
          companyId,
        ]
      );
    }

    const replyContent = flaggedForReview
      ? `${reply.replyText} (Note: You have multiple open enquiries—our team has flagged this for clarification.)`
      : reply.replyText;

    const assistantMsgId = crypto.randomUUID();
    const replyTime = new Date(Date.now() + 1).toISOString();
    const assistantMeta =
      reply.quickReplies && reply.quickReplies.length > 0
        ? JSON.stringify({ quickReplies: reply.quickReplies })
        : null;
    db.run(
      `INSERT INTO messages (id, company_id, conversation_id, sender, content, extracted_json, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?)`,
      [assistantMsgId, companyId, conversation!.id, replyContent, assistantMeta, replyTime]
    );

    db.run(
      `UPDATE conversations
       SET enquiry_id = ?, language = ?, state_json = ?, escalated = CASE WHEN ? = 1 THEN 1 ELSE escalated END, last_message_at = ?
       WHERE id = ? AND company_id = ?`,
      [
        targetEnquiryId,
        reply.extracted.languageDetected || input.language || 'en',
        JSON.stringify(hasNewProductCategory ? {} : reply.nextState),
        ext.escalateToSalesperson ? 1 : 0,
        replyTime,
        conversation!.id,
        companyId,
      ]
    );

    let autoFollowUpDate: string | null = null;
    const shouldAutoSchedule =
      targetEnquiryId && (reply.nextState.lastAskedField === 'complete' || ext.escalateToSalesperson);
    if (shouldAutoSchedule) {
      const existingFu = db.get<{ id: string }>(
        "SELECT id FROM follow_ups WHERE company_id = ? AND enquiry_id = ? AND status IN ('Pending', 'Rescheduled')",
        [companyId, targetEnquiryId]
      );
      if (!existingFu) {
        const isUrgent = ext.buyingUrgency === 'High' || ext.escalateToSalesperson;
        const targetDate = isUrgent
          ? dateStr
          : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        autoFollowUpDate = targetDate;
        db.run(
          `INSERT INTO follow_ups (id, company_id, enquiry_id, customer_id, assigned_salesperson_id, follow_up_date, status, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`,
          [
            crypto.randomUUID(),
            companyId,
            targetEnquiryId,
            customer!.id,
            input.userId ?? null,
            targetDate,
            'Auto-scheduled after WhatsApp enquiry capture',
            now,
            now,
          ]
        );
        db.run(
          "UPDATE enquiries SET next_follow_up_date = ?, status = CASE WHEN status = 'New Enquiry' THEN 'Follow-up Pending' ELSE status END, updated_at = ? WHERE id = ? AND company_id = ?",
          [targetDate, now, targetEnquiryId, companyId]
        );
      }
    }

    logAudit(db, {
      companyId,
      userId: input.userId ?? null,
      action: input.source === 'whatsapp_webhook' ? 'WHATSAPP_WEBHOOK_PROCESSED' : 'SIMULATOR_MESSAGE_PROCESSED',
      entityType: 'conversation',
      entityId: conversation!.id,
      details: {
        enquiryId: targetEnquiryId,
        enquiryCode: targetEnquiryCode,
        escalated: Boolean(ext.escalateToSalesperson),
        autoFollowUpDate,
      },
    });

    return {
      conversationId: conversation!.id,
      enquiryId: targetEnquiryId,
      enquiryCode: targetEnquiryCode,
      flaggedForReview,
      autoFollowUpDate,
      replyText: replyContent,
      quickReplies: reply.quickReplies || [],
      extracted: reply.extracted,
    };
  });
}
