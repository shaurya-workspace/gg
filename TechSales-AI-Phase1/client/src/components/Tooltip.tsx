import { HelpCircle } from 'lucide-react';
import { useState } from 'react';

export function InfoTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex items-center ml-1.5">
      <button
        type="button"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        aria-label="Help information"
        className="text-slate-400 hover:text-navy-600 focus:outline-none"
      >
        <HelpCircle className="w-4 h-4" />
      </button>
      {open && (
        <span className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-60 rounded-lg bg-navy-900 text-white text-xs p-2.5 shadow-lg z-50 pointer-events-none leading-relaxed">
          {text}
        </span>
      )}
    </span>
  );
}

const STATUS_BADGE_MAP: Record<string, string> = {
  'New Enquiry': 'bg-sky-50 text-sky-700 border-sky-200',
  'Hot Lead': 'bg-red-50 text-red-700 border-red-200',
  'Follow-up Pending': 'bg-amber-50 text-amber-700 border-amber-200',
  'Quotation Sent': 'bg-violet-50 text-violet-700 border-violet-200',
  Converted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Lost Lead': 'bg-slate-100 text-slate-600 border-slate-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rescheduled: 'bg-sky-50 text-sky-700 border-sky-200',
  Overdue: 'bg-red-50 text-red-700 border-red-200',
  'In Stock': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Low Stock': 'bg-amber-50 text-amber-700 border-amber-200',
  'Out of Stock': 'bg-red-50 text-red-700 border-red-200',
  Archived: 'bg-slate-100 text-slate-500 border-slate-200',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_BADGE_MAP[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {status}
    </span>
  );
}
