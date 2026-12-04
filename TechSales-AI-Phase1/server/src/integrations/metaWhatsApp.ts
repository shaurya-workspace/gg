import type { IWhatsAppProvider } from './interfaces.js';

export interface MetaWhatsAppConfig {
  enabled: boolean;
  phoneNumberId: string;
  wabaId?: string;
  accessToken: string;
  verifyToken: string;
}

export class MetaWhatsAppProvider implements IWhatsAppProvider {
  public readonly providerName = 'MetaWhatsAppCloudAPI';
  public readonly isConnected: boolean;

  constructor(private readonly config: MetaWhatsAppConfig) {
    this.isConnected = Boolean(config.enabled && config.phoneNumberId && config.accessToken);
  }

  async sendMessage(toPhone: string, message: string, quickReplies?: string[]): Promise<{ messageId: string; status: string }> {
    if (!this.isConnected) {
      throw new Error('Meta WhatsApp Cloud API is not configured or enabled.');
    }

    const cleanPhone = toPhone.replace(/\D/g, '');
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(this.config.phoneNumberId)}/messages`;

    let payload: Record<string, unknown>;
    if (quickReplies && quickReplies.length > 0 && quickReplies.length <= 3) {
      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanPhone,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: message.slice(0, 1024) },
          action: {
            buttons: quickReplies.slice(0, 3).map((label, idx) => ({
              type: 'reply',
              reply: {
                id: `opt_${idx}_${label.slice(0, 20)}`,
                title: label.slice(0, 20),
              },
            })),
          },
        },
      };
    } else if (quickReplies && quickReplies.length > 3) {
      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanPhone,
        type: 'interactive',
        interactive: {
          type: 'list',
          body: { text: message.slice(0, 1024) },
          action: {
            button: 'Choose Option',
            sections: [
              {
                title: 'Available Options',
                rows: quickReplies.slice(0, 10).map((label, idx) => ({
                  id: `row_${idx}`,
                  title: label.slice(0, 24),
                })),
              },
            ],
          },
        },
      };
    } else {
      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanPhone,
        type: 'text',
        text: { body: message.slice(0, 4096) },
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json()) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(data.error?.message || `Meta API error (${res.status})`);
    }

    return {
      messageId: data.messages?.[0]?.id || 'sent',
      status: 'sent',
    };
  }

  async sendTemplateMessage(
    toPhone: string,
    templateName = 'hello_world',
    languageCode = 'en_US'
  ): Promise<{ messageId: string; status: string }> {
    if (!this.isConnected) {
      throw new Error('Meta WhatsApp Cloud API is not configured or enabled.');
    }

    const cleanPhone = toPhone.replace(/\D/g, '');
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(this.config.phoneNumberId)}/messages`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode },
        },
      }),
    });

    const data = (await res.json()) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(data.error?.message || `Meta API error (${res.status})`);
    }

    return {
      messageId: data.messages?.[0]?.id || 'sent',
      status: 'sent',
    };
  }
}
