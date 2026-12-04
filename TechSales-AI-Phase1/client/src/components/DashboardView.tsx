import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Flame,
  MessageSquare,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import type { DashboardData, NavSection } from '../types';
import { InfoTooltip, StatusBadge } from './Tooltip';

export function DashboardView({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<DashboardData>('/api/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading your business dashboard...</div>;
  }

  if (error || !data) {
    return <div className="p-6 rounded-xl bg-red-50 text-red-700 border border-red-200">{error}</div>;
  }

  const { metrics, recentConversations, actionRequired } = data;

  const cards = [
    {
      label: "Today's Enquiries",
      value: metrics.todaysEnquiries,
      icon: ClipboardList,
      color: 'bg-sky-50 text-sky-700',
      onClick: () => onNavigate('enquiries'),
    },
    {
      label: 'New Customers Today',
      value: metrics.newCustomersToday,
      sub: `${metrics.totalCustomers} total customers`,
      icon: Users,
      color: 'bg-navy-50 text-navy-700',
      onClick: () => onNavigate('enquiries'),
    },
    {
      label: 'Hot Leads',
      value: metrics.hotLeads,
      icon: Flame,
      color: 'bg-red-50 text-red-600',
      onClick: () => onNavigate('enquiries'),
    },
    {
      label: 'Pending Follow-ups',
      value: metrics.pendingFollowUps,
      sub: metrics.overdueFollowUpsCount > 0 ? `${metrics.overdueFollowUpsCount} overdue` : 'All on track',
      icon: CalendarClock,
      color: 'bg-amber-50 text-amber-700',
      onClick: () => onNavigate('followups'),
    },
    {
      label: 'Converted Customers',
      value: metrics.convertedCustomers,
      icon: CheckCircle2,
      color: 'bg-emerald-50 text-emerald-700',
      onClick: () => onNavigate('enquiries'),
    },
  ];

  const hasActionItems =
    actionRequired.overdueFollowUps.length > 0 || actionRequired.attentionEnquiries.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 flex items-center">
            Business Overview
            <InfoTooltip text="All numbers on this dashboard are calculated live from your database—never estimated or fabricated." />
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">Live summary of enquiries, leads, and follow-ups.</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('conversations')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm transition"
        >
          <MessageSquare className="w-4 h-4" />
          Open WhatsApp Simulator
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              className="text-left bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-navy-200 transition"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-slate-500">{c.label}</span>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-3xl font-bold text-navy-900">{c.value}</div>
              {c.sub && <div className="text-xs text-slate-500 mt-1">{c.sub}</div>}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Action Required */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              Action Required
            </h3>
            <span className="text-xs text-slate-500">Immediate attention</span>
          </div>

          {!hasActionItems ? (
            <div className="py-10 text-center text-slate-500 text-sm">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              Everything is up to date! No overdue follow-ups or flagged enquiries right now.
            </div>
          ) : (
            <div className="space-y-3">
              {actionRequired.overdueFollowUps.map((f) => (
                <div
                  key={f.id}
                  onClick={() => onNavigate('followups')}
                  className="p-3.5 rounded-xl bg-red-50/70 border border-red-100 hover:border-red-200 cursor-pointer flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-navy-900">
                      {f.customer_name} <span className="text-xs font-normal text-slate-500">({f.customer_phone})</span>
                    </div>
                    <div className="text-xs text-red-700 mt-0.5">
                      Overdue follow-up ({f.follow_up_date}) • {f.product_requirement || f.enquiry_code}
                    </div>
                  </div>
                  <StatusBadge status="Overdue" />
                </div>
              ))}

              {actionRequired.attentionEnquiries.map((e) => (
                <div
                  key={e.id}
                  onClick={() => onNavigate('enquiries')}
                  className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-100 hover:border-amber-200 cursor-pointer flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-navy-900">
                      {e.customer_name} <span className="text-xs font-normal text-slate-500">• {e.enquiry_code}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {e.needs_review ? e.review_reason || 'Needs manual clarification' : `${e.product_requirement || 'Product'} ${e.preferred_brand || ''} ${e.budget || ''}`}
                    </div>
                  </div>
                  <StatusBadge status={e.needs_review ? 'Follow-up Pending' : e.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Conversations */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-navy-600" />
              Recent Conversations
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('conversations')}
              className="text-xs font-semibold text-navy-600 hover:text-navy-800"
            >
              View All
            </button>
          </div>

          {recentConversations.length === 0 ? (
            <div className="py-10 text-center text-slate-500 text-sm">
              No conversations yet. Try sending a test message in the{' '}
              <button
                type="button"
                onClick={() => onNavigate('conversations')}
                className="text-navy-700 font-semibold underline"
              >
                WhatsApp Simulator
              </button>
              .
            </div>
          ) : (
            <div className="space-y-3">
              {recentConversations.map((c) => (
                <div
                  key={c.id}
                  onClick={() => onNavigate('conversations')}
                  className="p-3.5 rounded-xl bg-slate-50 hover:bg-navy-50/50 border border-slate-100 cursor-pointer transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy-900">{c.customer_name}</span>
                    {c.enquiry_status && <StatusBadge status={c.enquiry_status} />}
                  </div>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-1">{c.last_message || 'No messages'}</p>
                  <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2">
                    <span>{c.customer_phone}</span>
                    {c.product_requirement && <span>• {c.product_requirement}</span>}
                    {c.escalated === 1 && <span className="text-red-600 font-semibold">• Escalated</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
