import { ArrowRight, CalendarClock, ClipboardList, LayoutDashboard, MessageSquare, Package, Settings, X } from 'lucide-react';
import { useState } from 'react';
import type { NavSection } from '../types';

const TOUR_STEPS: Array<{
  section: NavSection;
  title: string;
  description: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    section: 'dashboard',
    title: '1. Business Owner Dashboard',
    description:
      'See today’s enquiries, hot leads, pending follow-ups, and items needing immediate attention—all updated live from your database.',
    icon: LayoutDashboard,
  },
  {
    section: 'conversations',
    title: '2. WhatsApp Demo Simulator',
    description:
      'Test how customers message your shop in English, Hindi, or Hinglish. Our rule-based demo assistant asks one question at a time and automatically saves enquiries.',
    icon: MessageSquare,
  },
  {
    section: 'enquiries',
    title: '3. Automatic Enquiries & Excel',
    description:
      'Every customer requirement is neatly organized here. Filter by date, brand, or status and download colour-coded Excel (.xlsx) reports in one click.',
    icon: ClipboardList,
  },
  {
    section: 'products',
    title: '4. Product Catalogue',
    description:
      'Manage your laptops, desktops, and components. Add items one by one or bulk-import from Excel using our sample template.',
    icon: Package,
  },
  {
    section: 'followups',
    title: '5. Follow-up Tracker',
    description:
      'Never miss a customer callback. Schedule, reschedule, or complete follow-ups while viewing the customer’s chat history.',
    icon: CalendarClock,
  },
  {
    section: 'settings',
    title: '6. Settings & Backups',
    description:
      'Add salespersons to your team, configure pricing policies, and download or restore full database backups safely.',
    icon: Settings,
  },
];

export function ProductTour({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);

  if (!open) return null;

  const step = TOUR_STEPS[stepIndex];
  const Icon = step.icon;

  const handleNext = () => {
    if (stepIndex < TOUR_STEPS.length - 1) {
      const next = stepIndex + 1;
      setStepIndex(next);
      onNavigate(TOUR_STEPS[next].section);
    } else {
      onNavigate('dashboard');
      setStepIndex(0);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-navy-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-navy-50 text-navy-700 flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-navy-600">
                Quick Tour ({stepIndex + 1} of {TOUR_STEPS.length})
              </span>
              <h3 className="text-lg font-bold text-navy-900">{step.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            aria-label="Close tour"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed mb-6">{step.description}</p>

        <div className="flex items-center justify-between">
          <div className="flex gap-1.5">
            {TOUR_STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex ? 'w-6 bg-navy-900' : 'w-1.5 bg-slate-200'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-sm font-medium text-slate-600 hover:text-navy-900"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold"
            >
              {stepIndex === TOUR_STEPS.length - 1 ? 'Finish Tour' : 'Next'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
