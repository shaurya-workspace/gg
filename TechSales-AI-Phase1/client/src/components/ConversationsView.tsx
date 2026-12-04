import { Bot, Check, CheckCircle2, Headphones, IndianRupee, Laptop, Layers, MessageSquarePlus, Monitor, Send, ShieldAlert, Smartphone, Sparkles, User } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiRequest } from '../api';
import { InfoTooltip, StatusBadge } from './Tooltip';

interface ConversationSummary {
  id: string;
  customer_id: string;
  enquiry_id: string | null;
  language: 'en' | 'hi' | 'hinglish';
  escalated: number;
  last_message_at: string;
  customer_name: string;
  customer_phone: string;
  enquiry_code: string | null;
  product_requirement: string | null;
  preferred_brand: string | null;
  budget: string | null;
  enquiry_status: string | null;
  needs_review: number;
  last_message: string | null;
}

interface ChatMessage {
  id: string;
  sender: 'customer' | 'assistant' | 'salesperson';
  content: string;
  extracted_json?: string | null;
  created_at: string;
}

function getButtonIcon(label: string) {
  const l = label.toLowerCase();
  if (l.includes('laptop')) return Laptop;
  if (l.includes('desktop') || l.includes('monitor')) return Monitor;
  if (l.includes('component') || l.includes('ram') || l.includes('ssd') || l.includes('office') || l.includes('gaming') || l.includes('student'))
    return Layers;
  if (l.includes('sales') || l.includes('talk')) return Headphones;
  if (l.includes('₹') || l.includes('under') || l.includes('above')) return IndianRupee;
  if (l.includes('unit')) return CheckCircle2;
  return Sparkles;
}

function formatMsgTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function parseBubbleButtons(extractedJson?: string | null): string[] {
  if (!extractedJson) return [];
  try {
    const parsed = JSON.parse(extractedJson) as { quickReplies?: string[] };
    return Array.isArray(parsed.quickReplies) ? parsed.quickReplies : [];
  } catch {
    return [];
  }
}

const SAMPLE_SCENARIOS = [
  {
    label: 'English: Laptop',
    lang: 'en' as const,
    text: 'Hi, I need 2 HP laptops with i5 16GB RAM 512GB SSD under ₹55,000 urgently.',
  },
  {
    label: 'Hindi: Desktop',
    lang: 'hi' as const,
    text: 'नमस्ते, मुझे ऑफिस के लिए 3 Dell डेस्कटॉप चाहिए, बजट 45000 प्रति पीस है।',
  },
  {
    label: 'Hinglish: Gaming',
    lang: 'hinglish' as const,
    text: 'Bhai mujhe Asus ROG laptop chahiye RTX 4060 ke saath, budget 1.1 lakh hai.',
  },
  {
    label: 'Escalate Test',
    lang: 'en' as const,
    text: 'My old laptop screen is broken, I want a warranty replacement and final discount.',
  },
];

export function ConversationsView() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState<'en' | 'hi' | 'hinglish'>('en');
  const [simMessage, setSimMessage] = useState('');
  const [salesReply, setSalesReply] = useState('');
  const [startNewTopic, setStartNewTopic] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [lastCaptureBanner, setLastCaptureBanner] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadConversations = async (selectConvId?: string) => {
    const res = await apiRequest<{ conversations: ConversationSummary[] }>('/api/conversations');
    setConversations(res.conversations);
    const targetId = selectConvId ?? selectedId ?? res.conversations[0]?.id ?? null;
    if (targetId) {
      setSelectedId(targetId);
      const found = res.conversations.find((c) => c.id === targetId);
      if (found) {
        setCustomerName(found.customer_name);
        setPhone(found.customer_phone);
        setLanguage(found.language || 'en');
      }
      const msgRes = await apiRequest<{ messages: ChatMessage[] }>(`/api/conversations/${targetId}/messages`);
      setMessages(msgRes.messages);
    }
  };

  useEffect(() => {
    loadConversations().catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'));
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSelectConversation = async (conv: ConversationSummary) => {
    setSelectedId(conv.id);
    setCustomerName(conv.customer_name);
    setPhone(conv.customer_phone);
    setLanguage(conv.language || 'en');
    setError('');
    setLastCaptureBanner(null);
    const msgRes = await apiRequest<{ messages: ChatMessage[] }>(`/api/conversations/${conv.id}/messages`);
    setMessages(msgRes.messages);
  };

  const handleNewCustomerChat = () => {
    setSelectedId(null);
    setMessages([]);
    setCustomerName('');
    setPhone('');
    setSimMessage('');
    setError('');
    setLastCaptureBanner(null);
  };

  const sendCustomerMessage = async (textToSend: string) => {
    if (!textToSend.trim()) return;
    if (!customerName.trim() || !phone.trim()) {
      setError('Please enter Customer Name and Mobile Number at the top first.');
      return;
    }
    setError('');
    setSending(true);
    try {
      const res = await apiRequest<{
        conversationId: string;
        enquiryCode: string | null;
        flaggedForReview: boolean;
        autoFollowUpDate?: string | null;
      }>('/api/simulator/message', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          phone,
          message: textToSend,
          language,
          conversationId: selectedId || undefined,
          startNewTopic,
        }),
      });
      setSimMessage('');
      setStartNewTopic(false);
      if (res.enquiryCode) {
        const fuNote = res.autoFollowUpDate ? ` • Auto follow-up scheduled for ${res.autoFollowUpDate}` : '';
        setLastCaptureBanner(
          res.flaggedForReview
            ? `Saved to ${res.enquiryCode} (Flagged for manual clarification)${fuNote}`
            : `Automatically captured in Enquiry ${res.enquiryCode}${fuNote}`
        );
      }
      await loadConversations(res.conversationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleSendSimulated = async (e: FormEvent) => {
    e.preventDefault();
    await sendCustomerMessage(simMessage);
  };

  const handleSalesReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId || !salesReply.trim()) return;
    setError('');
    try {
      await apiRequest(`/api/conversations/${selectedId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message: salesReply }),
      });
      setSalesReply('');
      await loadConversations(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reply');
    }
  };

  const activeConv = conversations.find((c) => c.id === selectedId);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 flex items-center">
            WhatsApp Conversation Simulator
            <InfoTooltip text="Phase 1 uses a rule-based demonstration assistant (not a live AI or real WhatsApp connection). It asks one question at a time and saves structured enquiries automatically." />
          </h2>
          <p className="text-sm text-slate-500">
            Simulate customer enquiries in English, Hindi, or Hinglish and watch them capture automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={handleNewCustomerChat}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm"
        >
          <MessageSquarePlus className="w-4 h-4" />
          New Customer Chat
        </button>
      </div>

      {/* Clear Demo Assistant Disclosure */}
      <div className="rounded-xl bg-navy-50 border border-navy-200 px-4 py-3 flex items-center gap-3 text-xs text-navy-900">
        <Bot className="w-5 h-5 text-navy-700 shrink-0" />
        <span>
          <strong>Demonstration Mode (Phase 1):</strong> Replies are generated by a local rule-based demonstration
          assistant. It never invents prices or stock, and escalates unsupported requests to your sales team.
        </span>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
      {lastCaptureBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-medium">
          ✓ {lastCaptureBanner}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Conversation List */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col max-h-[640px]">
          <div className="px-4 py-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <span className="text-sm font-bold text-navy-900">Customer Chats ({conversations.length})</span>
          </div>
          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {conversations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No chats yet. Enter a customer name and mobile number on the right to start!
              </div>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectConversation(c)}
                  className={`w-full text-left p-4 hover:bg-slate-50 transition ${
                    selectedId === c.id ? 'bg-navy-50/70 border-l-4 border-l-navy-900' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-navy-900 truncate">{c.customer_name}</span>
                    {c.enquiry_status && <StatusBadge status={c.enquiry_status} />}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{c.customer_phone}</div>
                  <p className="text-xs text-slate-600 mt-1.5 line-clamp-1">{c.last_message}</p>
                  {c.escalated === 1 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 mt-1">
                      <ShieldAlert className="w-3 h-3" /> Escalated to Salesperson
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right: WhatsApp-style Chat Simulator */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col min-h-[600px] max-h-[640px]">
          {/* Customer Identity Bar */}
          <div className="bg-navy-900 text-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div>
              <label className="block text-[11px] text-navy-200 mb-1">Customer Name</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Amit Verma"
                className="w-full px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/50 text-sm focus:outline-none focus:bg-white/20"
              />
            </div>
            <div>
              <label className="block text-[11px] text-navy-200 mb-1">Mobile Number</label>
              <div className="relative">
                <Smartphone className="w-3.5 h-3.5 text-navy-200 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/50 text-sm focus:outline-none focus:bg-white/20"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-navy-200 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'hinglish')}
                className="w-full px-3 py-1.5 rounded-lg bg-navy-800 border border-white/20 text-white text-sm focus:outline-none"
              >
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="hinglish">Hinglish</option>
              </select>
            </div>
          </div>

          {activeConv?.enquiry_code && (
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                Linked Enquiry: <strong className="text-navy-900">{activeConv.enquiry_code}</strong>
                {activeConv.product_requirement ? ` • ${activeConv.product_requirement}` : ''}
                {activeConv.preferred_brand ? ` • ${activeConv.preferred_brand}` : ''}
                {activeConv.budget ? ` • ${activeConv.budget}` : ''}
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-navy-700 font-medium">
                <input
                  type="checkbox"
                  checked={startNewTopic}
                  onChange={(e) => setStartNewTopic(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Start separate new enquiry
              </label>
            </div>
          )}

          {/* Chat Thread */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#efeae2]">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <div className="bg-white/90 rounded-2xl p-6 max-w-md shadow-sm">
                  <h4 className="font-bold text-navy-900 mb-2">Try a Simulated WhatsApp Enquiry</h4>
                  <p className="text-xs text-slate-600 mb-4">
                    Enter a customer name and 10-digit mobile number above, then type a message or click a quick sample
                    below:
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {SAMPLE_SCENARIOS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => {
                          setLanguage(s.lang);
                          setSimMessage(s.text);
                          if (!customerName) setCustomerName('Rahul Mehta');
                          if (!phone) setPhone('9876543210');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-800 text-xs font-medium border border-navy-200 transition"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((m, idx) => {
                const isCustomer = m.sender === 'customer';
                const isSales = m.sender === 'salesperson';
                const isLatestMessage = idx === messages.length - 1;
                const bubbleButtons = !isCustomer && !isSales && isLatestMessage ? parseBubbleButtons(m.extracted_json) : [];
                return (
                  <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 shadow-sm text-sm ${
                        isCustomer
                          ? 'bg-[#d9fdd3] text-slate-900 rounded-tr-sm'
                          : isSales
                          ? 'bg-navy-900 text-white rounded-tl-sm'
                          : 'bg-white text-slate-900 rounded-tl-sm'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider mb-1 opacity-70">
                        {isCustomer ? (
                          <>
                            <User className="w-3 h-3" /> Simulated Customer
                          </>
                        ) : isSales ? (
                          <>
                            <User className="w-3 h-3" /> Salesperson
                          </>
                        ) : (
                          <>
                            <Bot className="w-3 h-3" /> Demo Assistant
                          </>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                      <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-60">
                        <span>{formatMsgTime(m.created_at)}</span>
                        {isCustomer && <Check className="w-3 h-3 text-sky-600" />}
                      </div>
                    </div>

                    {bubbleButtons.length > 0 && (
                      <div className="mt-1.5 max-w-[82%] w-full grid grid-cols-2 gap-1.5">
                        {bubbleButtons.map((btnLabel) => {
                          const BtnIcon = getButtonIcon(btnLabel);
                          return (
                            <button
                              key={btnLabel}
                              type="button"
                              disabled={sending}
                              onClick={() => sendCustomerMessage(btnLabel)}
                              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white hover:bg-sky-50 text-[#1d4ed8] border border-slate-200/90 text-xs font-semibold shadow-sm transition disabled:opacity-50"
                            >
                              <BtnIcon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{btnLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input Bar */}
          <div className="p-3 bg-white border-t border-slate-200 space-y-2">
            <form onSubmit={handleSendSimulated} className="flex gap-2">
              <input
                type="text"
                value={simMessage}
                onChange={(e) => setSimMessage(e.target.value)}
                placeholder="Type as customer (e.g. 'Need 5 Dell i5 laptops under 50k')..."
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-navy-600 outline-none"
              />
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                {sending ? 'Sending...' : 'Send as Customer'}
              </button>
            </form>

            {selectedId && (
              <form onSubmit={handleSalesReply} className="flex gap-2">
                <input
                  type="text"
                  value={salesReply}
                  onChange={(e) => setSalesReply(e.target.value)}
                  placeholder="Optional: Reply manually as Salesperson (for escalated chats)..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:ring-2 focus:ring-navy-600 outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold"
                >
                  Reply as Salesperson
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
