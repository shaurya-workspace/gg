import { Calendar, CheckCircle, ChevronDown, ChevronUp, Plus, Send, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api';
import type { EnquiryItem, FollowUpItem } from '../types';
import { InfoTooltip, StatusBadge } from './Tooltip';

export function FollowUpsView() {
  const [followUps, setFollowUps] = useState<FollowUpItem[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryItem[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [selectedEnquiryId, setSelectedEnquiryId] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<{ id: string; date: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [fRes, eRes] = await Promise.all([
        apiRequest<{ followUps: FollowUpItem[] }>('/api/followups'),
        apiRequest<{ enquiries: EnquiryItem[] }>('/api/enquiries'),
      ]);
      setFollowUps(fRes.followUps);
      setEnquiries(eRes.enquiries);
      if (!selectedEnquiryId && eRes.enquiries.length > 0) {
        setSelectedEnquiryId(eRes.enquiries[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load follow-ups');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSchedule = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/followups', {
        method: 'POST',
        body: JSON.stringify({ enquiryId: selectedEnquiryId, followUpDate, notes }),
      });
      setShowSchedule(false);
      setNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule follow-up');
    }
  };

  const handleComplete = async (id: string) => {
    await apiRequest(`/api/followups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Completed' }),
    });
    await loadData();
  };

  const handleReschedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    await apiRequest(`/api/followups/${rescheduleTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Rescheduled', followUpDate: rescheduleTarget.date }),
    });
    setRescheduleTarget(null);
    await loadData();
  };

  const handleRunAutoFollowUp = async (followUpId?: string) => {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ sentCount: number }>('/api/followups/run-auto', {
        method: 'POST',
        body: JSON.stringify(followUpId ? { followUpId } : {}),
      });
      setNotice(
        res.sentCount > 0
          ? `Sent ${res.sentCount} simulated follow-up message(s) in Conversations! (Phase 1 Simulator)`
          : 'No due follow-ups found for today.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run simulated follow-ups');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 flex items-center">
            Follow-up Management
            <InfoTooltip text="Track every scheduled customer callback. Overdue follow-ups automatically appear on your Dashboard." />
          </h2>
          <p className="text-sm text-slate-500">Schedule, reschedule, and complete customer follow-ups.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleRunAutoFollowUp()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm"
          >
            <Send className="w-4 h-4" />
            Run Due Auto Follow-ups (Simulator)
          </button>
          <button
            type="button"
            onClick={() => setShowSchedule(true)}
            disabled={enquiries.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Schedule Follow-up
          </button>
        </div>
      </div>

      {notice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">{notice}</div>}
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-500 text-sm">Loading follow-ups...</div>
        ) : followUps.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-sm">
            No follow-ups scheduled yet. Click <strong>Schedule Follow-up</strong> to set a reminder for any enquiry.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {followUps.map((f) => {
              const expanded = expandedId === f.id;
              return (
                <div key={f.id} className="p-4 sm:p-5 hover:bg-slate-50/50 transition">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-navy-900">{f.customer_name}</span>
                        <span className="text-xs text-slate-500">{f.customer_phone}</span>
                        <StatusBadge status={f.displayStatus} />
                      </div>
                      <div className="text-sm text-slate-700">
                        {f.enquiry_code} • {f.product_requirement || 'General Enquiry'}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" /> Date: <strong>{f.follow_up_date}</strong>
                        </span>
                        {f.salesperson_name && <span>Assigned: {f.salesperson_name}</span>}
                        {f.notes && <span>Note: {f.notes}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {f.status !== 'Completed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRunAutoFollowUp(f.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold"
                          >
                            <Send className="w-3.5 h-3.5" /> Send Simulated Follow-up
                          </button>
                          <button
                            type="button"
                            onClick={() => handleComplete(f.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
                          >
                            <CheckCircle className="w-3.5 h-3.5" /> Mark Complete
                          </button>
                          <button
                            type="button"
                            onClick={() => setRescheduleTarget({ id: f.id, date: f.follow_up_date })}
                            className="px-3 py-1.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-800 text-xs font-semibold"
                          >
                            Reschedule
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : f.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium"
                      >
                        Chat History {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="text-xs font-semibold text-slate-600">Recent Customer Conversation History</div>
                      {f.conversationHistory.length === 0 ? (
                        <div className="text-xs text-slate-400">No chat messages recorded for this customer yet.</div>
                      ) : (
                        f.conversationHistory.map((m, idx) => (
                          <div key={idx} className="text-xs text-slate-700">
                            <strong className="uppercase text-navy-800">{m.sender}:</strong> {m.content}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Schedule Modal */}
      {showSchedule && (
        <div className="fixed inset-0 z-50 bg-navy-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-navy-900">Schedule Follow-up</h3>
              <button type="button" onClick={() => setShowSchedule(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSchedule} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Select Enquiry</label>
                <select
                  value={selectedEnquiryId}
                  onChange={(e) => setSelectedEnquiryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  {enquiries.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.enquiry_code} — {eq.customer_name} ({eq.product_requirement || 'General'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Follow-up Date</label>
                <input
                  required
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Call with final quotation"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowSchedule(false)} className="px-4 py-2 text-sm text-slate-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold">
                  Save Follow-up
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-navy-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6">
            <h3 className="text-lg font-bold text-navy-900 mb-4">Reschedule Follow-up</h3>
            <form onSubmit={handleReschedule} className="space-y-4">
              <input
                required
                type="date"
                value={rescheduleTarget.date}
                onChange={(e) => setRescheduleTarget({ ...rescheduleTarget, date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 text-sm text-slate-600"
                >
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold">
                  Update Date
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
