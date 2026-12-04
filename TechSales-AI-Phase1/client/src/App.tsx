import {
  CalendarClock,
  ClipboardList,
  Compass,
  Laptop,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Settings,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from './api';
import { AuthScreen } from './components/AuthScreen';
import { ConversationsView } from './components/ConversationsView';
import { DashboardView } from './components/DashboardView';
import { EnquiriesView } from './components/EnquiriesView';
import { FollowUpsView } from './components/FollowUpsView';
import { ProductTour } from './components/ProductTour';
import { ProductsView } from './components/ProductsView';
import { SettingsView } from './components/SettingsView';
import type { AuthUser, CompanyInfo, NavSection } from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'conversations', label: 'Conversations', icon: MessageSquare },
  { id: 'enquiries', label: 'Enquiries', icon: ClipboardList },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'followups', label: 'Follow-ups', icon: CalendarClock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [hasCompanies, setHasCompanies] = useState<boolean>(true);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    const init = async () => {
      try {
        const status = await apiRequest<{ hasCompanies: boolean }>('/api/auth/setup-status');
        setHasCompanies(status.hasCompanies);
        const me = await apiRequest<{ user: AuthUser; company: CompanyInfo }>('/api/auth/me');
        setUser(me.user);
        setCompany(me.company);
      } catch {
        setUser(null);
      } finally {
        setCheckingAuth(false);
      }
    };
    init();
  }, []);

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setCompany(null);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-navy-900 font-medium">
        Loading TechSales AI...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        initialMode={hasCompanies ? 'login' : 'register'}
        onAuthenticated={(u, c, isNew) => {
          setUser(u);
          setCompany(c);
          setActiveSection('dashboard');
          if (isNew) setTourOpen(true);
        }}
      />
    );
  }

  const navigate = (section: NavSection) => {
    setActiveSection(section);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col bg-navy-900 text-white shrink-0">
        <div className="p-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
              <Laptop className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-base tracking-tight">TechSales AI</div>
              <div className="text-xs text-navy-200 truncate">{company?.name || 'Workspace'}</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition ${
                  active ? 'bg-white text-navy-900 shadow-sm font-semibold' : 'text-navy-100 hover:bg-white/10'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          <div className="px-3 py-2 rounded-xl bg-white/5 text-xs">
            <div className="font-semibold text-white truncate">{user.name}</div>
            <div className="text-navy-200 capitalize">{user.role}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-navy-200 hover:bg-white/10 hover:text-white transition"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-navy-900/50" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-64 bg-navy-900 text-white flex flex-col z-10">
            <div className="p-5 flex items-center justify-between border-b border-white/10">
              <span className="font-bold">TechSales AI</span>
              <button type="button" onClick={() => setMobileNavOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium ${
                      activeSection === item.id ? 'bg-white text-navy-900 font-semibold' : 'text-navy-100'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-navy-200"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-navy-900 md:hidden">{company?.name || 'TechSales AI'}</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-navy-50 hover:bg-navy-100 text-navy-800 text-xs font-semibold transition"
            >
              <Compass className="w-4 h-4" />
              Product Tour
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeSection === 'dashboard' && <DashboardView onNavigate={navigate} />}
          {activeSection === 'conversations' && <ConversationsView />}
          {activeSection === 'enquiries' && <EnquiriesView />}
          {activeSection === 'products' && <ProductsView />}
          {activeSection === 'followups' && <FollowUpsView />}
          {activeSection === 'settings' && <SettingsView user={user} />}
        </main>
      </div>

      <ProductTour open={tourOpen} onClose={() => setTourOpen(false)} onNavigate={navigate} />
    </div>
  );
}
