/**
 * Modular integration interfaces for Phase 2+ expansion.
 * Phase 1 uses only the local rule-based demonstration assistant and local Excel export.
 */

export type SupportedLanguage = 'en' | 'hi' | 'hinglish';

export interface CatalogProductSummary {
  name: string;
  brand: string;
  model: string;
  category: string;
  specifications: string | null;
  selling_price: number;
  stock_quantity: number;
  availability: string;
}

export interface AssistantContext {
  companyId: string;
  companyName: string;
  language: SupportedLanguage;
  customerName: string;
  conversationHistory: Array<{ sender: 'customer' | 'assistant' | 'salesperson'; content: string }>;
  currentState: Record<string, unknown>;
  availableProducts?: CatalogProductSummary[];
}

export interface ExtractedRequirement {
  productRequirement?: string;
  preferredBrand?: string;
  model?: string;
  configuration?: string;
  budget?: string;
  quantity?: number;
  buyingUrgency?: 'High' | 'Medium' | 'Low';
  languageDetected?: SupportedLanguage;
  escalateToSalesperson?: boolean;
  escalationReason?: string;
  isNewEnquiryTopic?: boolean;
  needsClarification?: boolean;
  clarificationReason?: string;
}

export interface AssistantReply {
  replyText: string;
  extracted: ExtractedRequirement;
  nextState: Record<string, unknown>;
  quickReplies?: string[];
  isDemoAssistant: true;
}

export interface IAssistantProvider {
  readonly providerName: string;
  readonly isLiveAI: boolean;
  processMessage(message: string, context: AssistantContext): Promise<AssistantReply>;
}

export interface IWhatsAppProvider {
  readonly providerName: string;
  readonly isConnected: boolean;
  sendMessage(toPhone: string, message: string): Promise<{ messageId: string; status: string }>;
}

export interface ISpreadsheetSyncProvider {
  readonly providerName: 'google_sheets' | 'microsoft_excel';
  readonly isConnected: boolean;
  syncEnquiries(companyId: string): Promise<{ syncedCount: number; syncedAt: string }>;
}

export interface IBillingSyncProvider {
  readonly providerName: 'tally' | 'vyapar';
  readonly isConnected: boolean;
  exportInvoiceDraft(enquiryId: string): Promise<{ externalRef: string }>;
}

export interface IVoiceTranscriptionProvider {
  readonly providerName: string;
  readonly isConnected: boolean;
  transcribeAudio(audioBuffer: Buffer, mimeType: string): Promise<{ text: string; language: string }>;
}

export interface IPaymentProvider {
  readonly providerName: string;
  readonly isConnected: boolean;
  createSubscriptionCheckout(companyId: string, planId: string): Promise<{ checkoutUrl: string }>;
}
