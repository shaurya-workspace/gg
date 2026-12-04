import { Router } from 'express';
import type { DbWrapper } from '../db/database.js';
import { MetaWhatsAppProvider, type MetaWhatsAppConfig } from '../integrations/metaWhatsApp.js';
import { processIncomingCustomerMessage } from '../services/conversationService.js';

interface CompanyRow {
  id: string;
  settings_json: string;
}

function parseWhatsAppConfig(settingsJson: string): MetaWhatsAppConfig | null {
  try {
    const parsed = JSON.parse(settingsJson || '{}') as { whatsapp?: MetaWhatsAppConfig };
    return parsed.whatsapp ?? null;
  } catch {
    return null;
  }
}

export function createWebhooksRouter(db: DbWrapper) {
  const router = Router();

  // Meta Webhook Verification Challenge
  router.get('/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode !== 'subscribe' || typeof token !== 'string' || typeof challenge !== 'string') {
      res.status(400).send('Invalid webhook verification request');
      return;
    }

    const companies = db.all<CompanyRow>('SELECT id, settings_json FROM companies');
    const matched = companies.some((c) => {
      const cfg = parseWhatsAppConfig(c.settings_json);
      return cfg?.verifyToken && cfg.verifyToken === token;
    });

    if (matched || (process.env.WHATSAPP_VERIFY_TOKEN && token === process.env.WHATSAPP_VERIFY_TOKEN)) {
      res.status(200).send(challenge);
      return;
    }

    res.status(403).send('Verify token mismatch');
  });

  // Meta Incoming WhatsApp Messages Webhook
  router.post('/whatsapp', async (req, res) => {
    // Always acknowledge Meta webhook quickly
    const body = req.body as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            metadata?: { phone_number_id?: string };
            contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
            messages?: Array<{
              from?: string;
              type?: string;
              text?: { body?: string };
              interactive?: {
                button_reply?: { title?: string };
                list_reply?: { title?: string };
              };
            }>;
          };
        }>;
      }>;
    };

    try {
      const companies = db.all<CompanyRow>('SELECT id, settings_json FROM companies');

      for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
          const value = change.value;
          const phoneNumberId = value?.metadata?.phone_number_id;
          const messages = value?.messages || [];
          if (!phoneNumberId || messages.length === 0) continue;

          // Match exact company owning this Phone Number ID
          const ownerCompany = companies.find((c) => {
            const cfg = parseWhatsAppConfig(c.settings_json);
            return cfg?.phoneNumberId === phoneNumberId;
          });
          if (!ownerCompany) continue;

          const waConfig = parseWhatsAppConfig(ownerCompany.settings_json);
          const contactName = value?.contacts?.[0]?.profile?.name || 'WhatsApp Customer';

          for (const msg of messages) {
            const fromPhone = msg.from;
            const textBody =
              msg.type === 'text'
                ? msg.text?.body
                : msg.type === 'interactive'
                ? msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title
                : undefined;

            if (!fromPhone || !textBody) continue;

            const result = await processIncomingCustomerMessage(db, {
              companyId: ownerCompany.id,
              customerName: contactName,
              phone: fromPhone,
              message: textBody,
              source: 'whatsapp_webhook',
            });

            if (waConfig?.enabled && waConfig.accessToken) {
              const provider = new MetaWhatsAppProvider(waConfig);
              await provider.sendMessage(fromPhone, result.replyText, result.quickReplies);
            }
          }
        }
      }
      res.status(200).json({ received: true });
    } catch (err) {
      console.error('[WhatsApp Webhook Error]', err);
      res.status(200).json({ received: true });
    }
  });

  return router;
}
