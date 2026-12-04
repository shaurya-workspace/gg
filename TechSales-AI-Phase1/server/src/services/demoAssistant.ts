import type {
  AssistantContext,
  AssistantReply,
  CatalogProductSummary,
  ExtractedRequirement,
  IAssistantProvider,
  SupportedLanguage,
} from '../integrations/interfaces.js';

const PRODUCT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Laptop', regex: /\b(buy\s*laptop|laptop|laptops|notebook|macbook|ultrabook|chromebook)\b|लैपटॉप/i },
  { label: 'Desktop', regex: /\b(buy\s*desktop|desktop|desktops|pc|workstation|all[- ]in[- ]one|aio|tower)\b|डेस्कटॉप/i },
  { label: 'Monitor', regex: /\b(monitor|monitors|display|screen)\b|मॉनिटर/i },
  { label: 'Graphics Card', regex: /\b(graphics\s*card|gpu|rtx\s*\d+|gtx\s*\d+|radeon|rx\s*\d+)\b/i },
  { label: 'Processor', regex: /\b(processor|cpu)\b/i },
  { label: 'Motherboard', regex: /\b(motherboard|mobo)\b/i },
  { label: 'RAM', regex: /\b(ram\s*stick|memory\s*module|ddr4|ddr5)\b/i },
  { label: 'SSD', regex: /\b(ssd|nvme|solid\s*state)\b/i },
  { label: 'Computer Accessories', regex: /\b(components|keyboard|mouse|webcam|headset|dock|bag|charger|adapter|ups|printer|accessories)\b/i },
];

const BRAND_LIST = [
  'HP',
  'Dell',
  'Lenovo',
  'Asus',
  'Acer',
  'Apple',
  'MSI',
  'Samsung',
  'LG',
  'Gigabyte',
  'Intel',
  'AMD',
  'Nvidia',
  'Logitech',
  'Corsair',
  'Kingston',
  'Crucial',
  'WD',
  'Seagate',
  'BenQ',
];

const UNSUPPORTED_PATTERNS = [
  /\b(talk\s*to\s*sales|talk\s*to\s*salesperson|human\s*agent|call\s*me)\b/i,
  /\b(repair|service\s*center|broken|warranty\s*claim|refund|return|replace|complaint|not\s*working|damaged)\b/i,
  /\b(confirm\s*order|place\s*order|book\s*now|final\s*price|discount|negotiate|credit\s*period|emi\s*approval|gst\s*credit)\b/i,
  /\b(server\s*rack|data\s*center|lease|rental|rent\s*laptop)\b/i,
  /(खराब|वारंटी|रिपेयर|रिफंड|वापस|शिकायत|डिस्काउंट|फाइनल\s*रेट|ऑर्डर\s*कन्फर्म)/i,
];

function detectLanguage(text: string, fallback: SupportedLanguage): SupportedLanguage {
  // Devanagari script -> Hindi
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi';
  }
  // Common Hinglish tokens
  if (
    /\b(chahiye|chaahiye|kitne|kitna|batao|bataiye|bhai|ji|mera|meri|humko|mujhe|budget\s*hai|lena\s*hai|mil\s*jayega|kya\s*rate|jaldi|abhi|kaun\s*sa)\b/i.test(
      text
    )
  ) {
    return 'hinglish';
  }
  return fallback || 'en';
}

export function extractRequirementsFromText(
  text: string,
  fallbackLang: SupportedLanguage = 'en'
): ExtractedRequirement {
  const extracted: ExtractedRequirement = {
    languageDetected: detectLanguage(text, fallbackLang),
  };

  // Escalation check
  for (const pat of UNSUPPORTED_PATTERNS) {
    if (pat.test(text)) {
      extracted.escalateToSalesperson = true;
      extracted.escalationReason =
        'Customer asked about repairs, warranty, order confirmation, pricing negotiation, or specialized commercial terms.';
      break;
    }
  }

  // Product category (check Laptop/Desktop/Monitor first; only match component categories if not part of a spec like "512GB SSD" or "16GB RAM")
  for (const item of PRODUCT_PATTERNS) {
    if (item.regex.test(text)) {
      if (
        (item.label === 'SSD' || item.label === 'RAM' || item.label === 'Processor' || item.label === 'Graphics Card') &&
        (/\b\d+\s*(?:GB|TB)\s*(?:SSD|RAM|DDR[45])\b/i.test(text) || /\b(i[3579]|ryzen|rtx|gtx)\b/i.test(text))
      ) {
        continue;
      }
      extracted.productRequirement = item.label;
      break;
    }
  }

  // Brand
  for (const brand of BRAND_LIST) {
    const brandRegex = new RegExp(`\\b${brand}\\b`, 'i');
    if (brandRegex.test(text)) {
      extracted.preferredBrand = brand;
      break;
    }
  }

  // Model patterns
  const modelMatch = text.match(
    /\b(ThinkPad\s*[A-Z0-9-]*|IdeaPad\s*[A-Z0-9\s-]{0,12}|Inspiron\s*[0-9]{2,4}|Latitude\s*[0-9]{3,4}|Vostro\s*[0-9]{3,4}|XPS\s*[0-9]{2}|Pavilion\s*[A-Z0-9-]*|Victus\s*[A-Z0-9-]*|EliteBook\s*[A-Z0-9-]*|ProBook\s*[A-Z0-9-]*|MacBook\s*(?:Air|Pro)?\s*(?:M[1-4])?|VivoBook\s*[A-Z0-9-]*|ZenBook\s*[A-Z0-9-]*|ROG\s*[A-Z0-9-]*|Aspire\s*[0-9]{1,2}|Nitro\s*[0-9]{1,2}|OptiPlex\s*[0-9]{3,4})\b/i
  );
  if (modelMatch) {
    extracted.model = modelMatch[0].trim();
  }

  // Configuration extraction (CPU, RAM, Storage, GPU, Screen)
  const configParts: string[] = [];
  const cpuMatch = text.match(/\b(i[3579](?:\s*[-–]?\s*\d{4,5}[A-Z]{0,2})?|ryzen\s*[3579](?:\s*\d{4}[A-Z]{0,2})?|m[1-4](?:\s*(?:pro|max))?)\b/i);
  if (cpuMatch) configParts.push(cpuMatch[0].trim());

  const ramMatch = text.match(/\b(\d{1,3}\s*GB\s*(?:RAM|DDR[45])?)\b/i);
  if (ramMatch && !/ssd|hdd|nvme/i.test(ramMatch[0])) {
    const val = ramMatch[1].trim();
    if (/^(4|8|12|16|24|32|64|128)\s*GB/i.test(val)) {
      configParts.push(val.toUpperCase().includes('RAM') ? val : `${val} RAM`);
    }
  }

  const storageMatch = text.match(/\b((?:128|256|512)\s*GB\s*(?:SSD|NVMe|HDD)?|(?:1|2|4)\s*TB\s*(?:SSD|NVMe|HDD)?)\b/i);
  if (storageMatch) {
    configParts.push(storageMatch[0].trim());
  }

  const gpuMatch = text.match(/\b((?:RTX|GTX)\s*\d{4}(?:\s*Ti)?|Radeon\s*RX\s*\d{4})\b/i);
  if (gpuMatch) {
    configParts.push(gpuMatch[0].trim());
  }

  const usageMatch = text.match(/\b(office\s*use|home\s*use|business\s*use|gaming|coding|programming|video\s*editing|student|basic\s*use|general\s*use)\b/i);
  if (usageMatch && configParts.length === 0) {
    configParts.push(usageMatch[0].trim());
  }

  if (configParts.length > 0) {
    extracted.configuration = Array.from(new Set(configParts)).join(', ');
  }

  // Budget extraction (INR: 50k, 50,000, 1.2 lakh, under 60000, 45k-55k)
  const budgetRange = text.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\s*(?:-|to)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?/i);
  if (budgetRange) {
    extracted.budget = budgetRange[0].trim();
  } else {
    const singleBudget = text.match(
      /(?:budget|under|around|approx|upto|up\s*to|max|₹|rs\.?|inr)\s*(?:of|is|hai|:)?\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakh|lac|l)?\b|\b(\d{2,3}\s*k|\d(?:\.\d+)?\s*(?:lakh|lac))\b/i
    );
    if (singleBudget) {
      extracted.budget = singleBudget[0].trim();
    } else if (/^\s*(?:₹|rs\.?)?\s*(\d{4,7})\s*$/i.test(text)) {
      extracted.budget = `₹${text.trim().replace(/[^\d]/g, '')}`;
    }
  }

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

  // Quantity extraction (supports "2 HP laptops", "two HP laptops", "5 units", "10 Dell monitors")
  const qtyMatch = text.match(/\b(\d{1,4})\s+(?:[A-Za-z-]+\s+){0,2}(?:units?|pcs?|pieces?|nos?|laptops?|desktops?|monitors?|systems?|computers?)\b/i)
    || text.match(/\b(?:qty|quantity)\s*[:=-]?\s*(\d{1,4})\b/i);
  if (qtyMatch) {
    const qty = Number(qtyMatch[1]);
    if (qty > 0 && qty <= 5000) {
      extracted.quantity = qty;
    }
  } else {
    const wordQtyMatch = text.match(
      /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:[A-Za-z-]+\s+){0,2}(?:units?|pcs?|pieces?|nos?|laptops?|desktops?|monitors?|systems?|computers?)\b/i
    );
    if (wordQtyMatch) {
      extracted.quantity = WORD_NUMBERS[wordQtyMatch[1].toLowerCase()];
    } else if (/^\s*(\d{1,3})\s*$/.test(text)) {
      const num = Number(text.trim());
      if (num >= 1 && num <= 500) {
        extracted.quantity = num;
      }
    }
  }

  // Buying urgency
  if (/\b(urgent|today|immediately|asap|right\s*now|this\s*week|jaldi|aaj|abhi)\b/i.test(text) || /(आज|तुरंत|जल्दी)/.test(text)) {
    extracted.buyingUrgency = 'High';
  } else if (/\b(next\s*week|this\s*month|soon|few\s*days|agale\s*hafte)\b/i.test(text)) {
    extracted.buyingUrgency = 'Medium';
  } else if (/\b(just\s*checking|next\s*month|later|exploring|baad\s*mein)\b/i.test(text)) {
    extracted.buyingUrgency = 'Low';
  }

  return extracted;
}

const PROMPTS = {
  en: {
    intro: (company: string) =>
      `Hello! I am the TechSales AI Demonstration Assistant for ${company}. I can help note down your computer or laptop requirement for our sales team.`,
    askProduct: 'Which product are you looking for today (for example: Laptop, Desktop, Monitor, or Accessories)?',
    askBrand: 'Do you have a preferred brand (such as HP, Dell, Lenovo, Asus, or Apple), or are you open to suggestions?',
    askConfig: 'What configuration or usage do you need (for example: i5/Ryzen 5, 16GB RAM, 512GB SSD, or office/gaming use)?',
    askBudget: 'What is your approximate budget per unit (in ₹)?',
    askQuantity: 'How many units do you need?',
    complete:
      'Thank you! I have noted your requirements for our sales team. Please note I am a demonstration assistant and cannot quote final prices or confirm stock—a salesperson will contact you shortly with exact availability and a quote.',
    escalate:
      'I am a demonstration assistant and cannot handle pricing negotiations, repairs, warranty claims, or order confirmations. I have flagged this conversation for a salesperson to assist you directly.',
  },
  hi: {
    intro: (company: string) =>
      `नमस्ते! मैं ${company} का TechSales AI डेमो असिस्टेंट हूँ। मैं आपकी लैपटॉप या कंप्यूटर की ज़रूरत नोट करके हमारी सेल्स टीम तक पहुँचा सकता हूँ।`,
    askProduct: 'आपको कौन सा प्रोडक्ट चाहिए (जैसे लैपटॉप, डेस्कटॉप, मॉनिटर या एक्सेसरीज़)?',
    askBrand: 'क्या आपकी कोई पसंदीदा ब्रांड है (जैसे HP, Dell, Lenovo, Asus, Apple), या कोई भी अच्छी ब्रांड चलेगी?',
    askConfig: 'आपको किस तरह का कॉन्फ़िगरेशन चाहिए (जैसे i5, 16GB RAM, 512GB SSD, ऑफिस या गेमिंग के लिए)?',
    askBudget: 'आपका अनुमानित बजट प्रति यूनिट (₹ में) क्या है?',
    askQuantity: 'आपको कुल कितनी यूनिट्स चाहिए?',
    complete:
      'धन्यवाद! मैंने आपकी सभी जानकारी हमारी सेल्स टीम के लिए नोट कर ली है। कृपया ध्यान दें कि मैं एक डेमो असिस्टेंट हूँ—असली कीमत और स्टॉक की पुष्टि हमारे सेल्सपर्सन जल्द ही करेंगे।',
    escalate:
      'मैं एक डेमो असिस्टेंट हूँ और रिपेयर, वारंटी, डिस्काउंट या ऑर्डर कन्फर्मेशन नहीं कर सकता। मैंने आपकी चैट को हमारे सेल्सपर्सन को भेज दिया है।',
  },
  hinglish: {
    intro: (company: string) =>
      `Namaste! Main ${company} ka TechSales AI Demo Assistant hoon. Main aapki laptop ya computer requirement note karke sales team ko bhej sakta hoon.`,
    askProduct: 'Aapko kaunsa product chahiye (jaise Laptop, Desktop, Monitor, ya Accessories)?',
    askBrand: 'Koi preferred brand hai (jaise HP, Dell, Lenovo, Asus, Apple) ya koi bhi chalega?',
    askConfig: 'Aapko kya configuration chahiye (jaise i5/Ryzen 5, 16GB RAM, 512GB SSD, office ya gaming use)?',
    askBudget: 'Aapka approximate budget per unit (₹ mein) kitna hai?',
    askQuantity: 'Aapko kitne units chahiye?',
    complete:
      'Thank you! Maine aapki requirement sales team ke liye note kar li hai. Please note main ek demo assistant hoon—exact price aur stock availability hamare salesperson jaldi confirm karenge.',
    escalate:
      'Main ek demo assistant hoon aur price negotiation, repair, warranty, ya order confirm nahi kar sakta. Maine aapki chat salesperson ko escalate kar di hai.',
  },
};

function parseBudgetMaxINR(budget?: string): number | null {
  if (!budget) return null;
  const cleaned = budget.toLowerCase().replace(/,/g, '');
  const matches = [...cleaned.matchAll(/(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?/g)];
  if (matches.length === 0) return null;
  const last = matches[matches.length - 1];
  let num = Number(last[1]);
  if (!Number.isFinite(num)) return null;
  const unit = last[2];
  if (unit === 'k') num *= 1000;
  else if (unit === 'lakh' || unit === 'lac' || unit === 'l') num *= 100000;
  return num > 0 ? num : null;
}

function mapRequirementToCategory(req?: string): string | null {
  if (!req) return null;
  const map: Record<string, string> = {
    Laptop: 'Laptops',
    Desktop: 'Desktops',
    Monitor: 'Monitors',
    'Graphics Card': 'Graphics Cards',
    Processor: 'Processors',
    Motherboard: 'Motherboards',
    RAM: 'RAM',
    SSD: 'SSDs',
    'Computer Accessories': 'Computer Accessories',
  };
  return map[req] ?? null;
}

function findMatchingCatalogProducts(
  products: CatalogProductSummary[] | undefined,
  state: { productRequirement?: string; preferredBrand?: string; budget?: string }
): CatalogProductSummary[] {
  if (!products || products.length === 0) return [];
  const targetCategory = mapRequirementToCategory(state.productRequirement);
  const maxBudget = parseBudgetMaxINR(state.budget);

  return products
    .filter((p) => p.stock_quantity > 0)
    .filter((p) => !targetCategory || p.category === targetCategory)
    .filter(
      (p) =>
        !state.preferredBrand ||
        state.preferredBrand.toLowerCase() === 'any' ||
        p.brand.toLowerCase() === state.preferredBrand.toLowerCase()
    )
    .filter((p) => !maxBudget || p.selling_price <= maxBudget * 1.1)
    .slice(0, 3);
}

function formatCatalogMatches(matches: CatalogProductSummary[], lang: SupportedLanguage): string {
  const lines = matches.map(
    (m, i) =>
      `${i + 1}. ${m.name} (${m.brand} ${m.model})${m.specifications ? ` — ${m.specifications}` : ''} | Listed Price: ₹${m.selling_price.toLocaleString('en-IN')} | ${m.availability}`
  );
  if (lang === 'hi') {
    return `\n\nहमारे कैटलॉग में उपलब्ध विकल्प:\n${lines.join('\n')}`;
  }
  if (lang === 'hinglish') {
    return `\n\nHamare catalogue mein available options:\n${lines.join('\n')}`;
  }
  return `\n\nAvailable options from our shop catalogue:\n${lines.join('\n')}`;
}

export class RuleBasedDemoAssistant implements IAssistantProvider {
  public readonly providerName = 'RuleBasedDemoAssistant-Phase1';
  public readonly isLiveAI = false;

  async processMessage(message: string, context: AssistantContext): Promise<AssistantReply> {
    const extracted = extractRequirementsFromText(message, context.language);
    const lang = extracted.languageDetected || context.language || 'en';
    const copy = PROMPTS[lang];

    const state = { ...(context.currentState || {}) } as {
      productRequirement?: string;
      preferredBrand?: string;
      configuration?: string;
      budget?: string;
      quantity?: number;
      askedIntro?: boolean;
      lastAskedField?: string;
      shownCatalogPreview?: boolean;
    };

    // Handle "any brand / koi bhi chalega" when asked for preferred brand
    if (
      state.lastAskedField === 'preferredBrand' &&
      !extracted.preferredBrand &&
      (/\b(any|anything|no\s*preference|doesn'?t\s*matter|whichever|koi\s*bhi|sab\s*chalega|chalega)\b/i.test(message) ||
        /(कोई\s*भी|चलेगा)/.test(message))
    ) {
      extracted.preferredBrand = 'Any';
    }

    // Handle free-text usage answer when asked for configuration
    if (state.lastAskedField === 'configuration' && !extracted.configuration && message.trim().length >= 3) {
      extracted.configuration = message.trim().slice(0, 120);
    }

    // If the assistant previously asked for budget and the user replied with a plain number
    if (state.lastAskedField === 'budget' && !extracted.budget && /^\s*\d{4,7}\s*$/.test(message)) {
      extracted.budget = `₹${message.trim()}`;
      delete extracted.quantity;
    }

    // If the previous enquiry was already complete and the customer clicks "Buy Another Product" or "Buy Laptop", start a fresh requirement flow
    if (state.lastAskedField === 'complete') {
      if (/\b(buy\s*another|another\s*product|new\s*enquiry)\b/i.test(message)) {
        delete state.productRequirement;
        delete state.preferredBrand;
        delete state.configuration;
        delete state.budget;
        delete state.quantity;
        delete state.shownCatalogPreview;
      } else if (extracted.productRequirement) {
        delete state.preferredBrand;
        delete state.configuration;
        delete state.budget;
        delete state.quantity;
        delete state.shownCatalogPreview;
      }
    }

    // If we are mid-flow answering configuration/budget/quantity/brand, don't let a spec word accidentally overwrite productRequirement
    if (
      state.productRequirement &&
      (state.lastAskedField === 'configuration' ||
        state.lastAskedField === 'budget' ||
        state.lastAskedField === 'quantity' ||
        state.lastAskedField === 'preferredBrand')
    ) {
      delete extracted.productRequirement;
    }

    if (extracted.productRequirement) state.productRequirement = extracted.productRequirement;
    if (extracted.preferredBrand) state.preferredBrand = extracted.preferredBrand;
    if (extracted.configuration) state.configuration = extracted.configuration;
    if (extracted.budget) state.budget = extracted.budget;
    if (extracted.quantity) state.quantity = extracted.quantity;

    if (extracted.escalateToSalesperson) {
      return {
        replyText: copy.escalate,
        extracted,
        nextState: { ...state, askedIntro: true, lastAskedField: 'escalated' },
        isDemoAssistant: true,
      };
    }

    const prefix = !state.askedIntro && context.conversationHistory.length <= 1 ? `${copy.intro(context.companyName)} ` : '';
    state.askedIntro = true;

    let nextQuestion: string;
    let catalogNote = '';
    let quickReplies: string[] = [];
    const matches = state.productRequirement ? findMatchingCatalogProducts(context.availableProducts, state) : [];

    if (!state.productRequirement) {
      nextQuestion = copy.askProduct;
      state.lastAskedField = 'productRequirement';
      quickReplies = ['Buy Laptop', 'Buy Desktop', 'Components', 'Talk to Sales'];
    } else if (!state.preferredBrand) {
      nextQuestion = copy.askBrand;
      state.lastAskedField = 'preferredBrand';
      quickReplies = ['HP', 'Dell', 'Lenovo', 'Asus', 'Apple', lang === 'en' ? 'Any Brand' : 'Koi bhi chalega'];
    } else if (!state.configuration) {
      if (!state.shownCatalogPreview && matches.length > 0) {
        catalogNote = `${formatCatalogMatches(matches, lang)}\n\n`;
        state.shownCatalogPreview = true;
      }
      nextQuestion = copy.askConfig;
      state.lastAskedField = 'configuration';
      quickReplies = ['Office Use', 'Student / Coding', 'Gaming', 'i5, 16GB RAM, 512GB SSD'];
    } else if (!state.budget) {
      if (!state.shownCatalogPreview && matches.length > 0) {
        catalogNote = `${formatCatalogMatches(matches, lang)}\n\n`;
        state.shownCatalogPreview = true;
      }
      nextQuestion = copy.askBudget;
      state.lastAskedField = 'budget';
      quickReplies = ['Under ₹35,000', 'Under ₹50,000', '₹50,000 - ₹75,000', 'Above ₹75,000'];
    } else if (!state.quantity) {
      if (!state.shownCatalogPreview && matches.length > 0) {
        catalogNote = `${formatCatalogMatches(matches, lang)}\n\n`;
        state.shownCatalogPreview = true;
      }
      nextQuestion = copy.askQuantity;
      state.lastAskedField = 'quantity';
      quickReplies = ['1 unit', '2 units', '5 units', '10 units'];
    } else {
      nextQuestion = matches.length > 0 ? `${copy.complete}${formatCatalogMatches(matches, lang)}` : copy.complete;
      state.lastAskedField = 'complete';
      quickReplies = ['Talk to Sales', 'Buy Another Product'];
    }

    return {
      replyText: `${prefix}${catalogNote}${nextQuestion}`.trim(),
      extracted,
      nextState: state,
      quickReplies,
      isDemoAssistant: true,
    };
  }
}

export const demoAssistant = new RuleBasedDemoAssistant();
