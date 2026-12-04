import { Database, Download, MessageSquare, Plug, Send, Shield, Upload, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest } from '../api';
import type { AuthUser } from '../types';

interface SettingsData {
  company: {
    id: string;
    name: string;
    city: string | null;
    phone: string | null;
    pricingPolicy: {
      allowAutoDiscount?: boolean;
      maxSalespersonDiscountPercent?: number;
      requireOwnerApprovalForBulk?: boolean;
      gstIncludedInDisplay?: boolean;
    };
  };
  users: Array<{ id: string; name: string; email: string; role: 'owner' | 'salesperson'; is_active: number }>;
  integrations: Array<{ key: string; name: string; status: string; connected: boolean }>;
  auditLogs: Array<{ id: string; action: string; entity_type: string; created_at: string; user_name: string | null }>;
  whatsappConfig?: {
    enabled: boolean;
    phoneNumberId: string;
    wabaId: string;
    verifyToken: string;
    hasAccessToken: boolean;
    maskedAccessToken: string;
  };
}

export function SettingsView({ user }: { user: AuthUser }) {
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'salesperson' | 'owner'>('salesperson');
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const [waEnabled, setWaEnabled] = useState(false);
  const [waPhoneId, setWaPhoneId] = useState('');
  const [waWabaId, setWaWabaId] = useState('');
  const [waVerifyToken, setWaVerifyToken] = useState('');
  const [waAccessToken, setWaAccessToken] = useState('');
  const [waTestPhone, setWaTestPhone] = useState('');

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SettingsData>('/api/settings');
      setData(res);
      if (res.whatsappConfig) {
        setWaEnabled(res.whatsappConfig.enabled);
        setWaPhoneId(res.whatsappConfig.phoneNumberId);
        setWaWabaId(res.whatsappConfig.wabaId);
        setWaVerifyToken(res.whatsappConfig.verifyToken);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiRequest('/api/settings/users', {
        method: 'POST',
        body: JSON.stringify({ name: newName, email: newEmail, password: newPassword, role: newRole }),
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setMessage('Team member added successfully.');
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add user');
    }
  };

  const handleToggleUser = async (id: string) => {
    setError('');
    try {
      await apiRequest(`/api/settings/users/${id}/toggle`, { method: 'PATCH' });
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    }
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setMessage('');
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await apiRequest<{ message: string }>('/api/settings/restore', {
        method: 'POST',
        body: formData,
      });
      setMessage(res.message);
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const handleSaveWhatsApp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiRequest('/api/settings/whatsapp', {
        method: 'PATCH',
        body: JSON.stringify({
          enabled: waEnabled,
          phoneNumberId: waPhoneId,
          wabaId: waWabaId,
          verifyToken: waVerifyToken,
          accessToken: waAccessToken || undefined,
        }),
      });
      setWaAccessToken('');
      setMessage('Meta WhatsApp settings saved securely.');
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save WhatsApp settings');
    }
  };

  const handleTestWhatsApp = async () => {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ messageId: string }>('/api/settings/whatsapp/test', {
        method: 'POST',
        body: JSON.stringify({ toPhone: waTestPhone }),
      });
      setMessage(`Test WhatsApp message sent! (Message ID: ${res.messageId})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test message failed');
    }
  };

  if (loading || !data) {
    return <div className="p-8 text-center text-slate-500 text-sm">Loading settings...</div>;
  }

  const isOwner = user.role === 'owner';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-navy-900">Settings & Administration</h2>
        <p className="text-sm text-slate-500">
          Manage your team, pricing policies, database backups, and future integrations.
        </p>
      </div>

      {message && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">{message}</div>}
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Team Management */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-navy-600" />
            Team Members ({data.users.length})
          </h3>

          <div className="divide-y divide-slate-100">
            {data.users.map((u) => (
              <div key={u.id} className="py-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-navy-900">
                    {u.name}{' '}
                    <span className="text-[11px] uppercase px-2 py-0.5 rounded-full bg-navy-50 text-navy-700 ml-1">
                      {u.role}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </div>
                {isOwner && u.id !== user.userId && (
                  <button
                    type="button"
                    onClick={() => handleToggleUser(u.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                      u.is_active ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {u.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                )}
              </div>
            ))}
          </div>

          {isOwner && (
            <form onSubmit={handleAddUser} className="pt-4 border-t border-slate-100 space-y-3">
              <div className="text-xs font-semibold text-slate-700">Add New Salesperson / Owner</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Full Name"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'salesperson' | 'owner')}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="salesperson">Salesperson</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email address"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  required
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Password (min 8 chars)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-semibold">
                Add Team Member
              </button>
            </form>
          )}
        </div>

        {/* Backup & Restore + Integrations */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-navy-600" />
              Database Backup & Restore
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your business data is stored locally in a persistent SQLite database. Download a backup regularly and keep
              it in a safe folder.
            </p>
            {isOwner ? (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => (window.location.href = '/api/settings/backup')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download Backup (.sqlite)
                </button>
                <input ref={restoreInputRef} type="file" accept=".sqlite,.db" onChange={handleRestoreFile} className="hidden" />
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <Upload className="w-4 h-4" />
                  Restore from Backup
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Only company owners can download or restore backups.</div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-3">
            <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <Plug className="w-5 h-5 text-navy-600" />
              Future Integrations Readiness
            </h3>
            <div className="divide-y divide-slate-100">
              {data.integrations.map((intg) => (
                <div key={intg.key} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800">{intg.name}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                    {intg.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {isOwner && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-emerald-600" />
                Meta WhatsApp Cloud API Setup (Phase 2)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Paste your Phone Number ID and Access Token from Meta Developer Console. Your token is stored on the server and never shown back.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-navy-900 cursor-pointer">
              <input
                type="checkbox"
                checked={waEnabled}
                onChange={(e) => setWaEnabled(e.target.checked)}
                className="rounded border-slate-300"
              />
              Enable Live WhatsApp Replies
            </label>
          </div>

          <form onSubmit={handleSaveWhatsApp} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number ID</label>
              <input
                value={waPhoneId}
                onChange={(e) => setWaPhoneId(e.target.value)}
                placeholder="e.g. 543210987654321"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Access Token {data.whatsappConfig?.hasAccessToken ? `(Saved: ${data.whatsappConfig.maskedAccessToken})` : ''}
              </label>
              <input
                type="password"
                value={waAccessToken}
                onChange={(e) => setWaAccessToken(e.target.value)}
                placeholder={data.whatsappConfig?.hasAccessToken ? 'Leave blank to keep existing token' : 'Paste Meta Access Token'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Webhook Verify Token</label>
              <input
                required
                value={waVerifyToken}
                onChange={(e) => setWaVerifyToken(e.target.value)}
                placeholder="techsales_verify"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Webhook Endpoint Path</label>
              <input
                readOnly
                value={`${window.location.origin}/api/webhooks/whatsapp`}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600"
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
              <button type="submit" className="px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold">
                Save WhatsApp Settings
              </button>

              <div className="flex items-center gap-2">
                <input
                  value={waTestPhone}
                  onChange={(e) => setWaTestPhone(e.target.value)}
                  placeholder="Your WhatsApp e.g. 919876543210"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs w-52"
                />
                <button
                  type="button"
                  onClick={handleTestWhatsApp}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5" /> Send Test Message
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {isOwner && data.auditLogs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h3 className="text-base font-bold text-navy-900 flex items-center gap-2 mb-3">
            <Shield className="w-5 h-5 text-navy-600" />
            Recent Security & Activity Logs
          </h3>
          <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
            {data.auditLogs.map((a) => (
              <div key={a.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 text-slate-600">
                <span>
                  <strong className="text-navy-900">{a.action}</strong> • {a.entity_type}{' '}
                  {a.user_name ? `by ${a.user_name}` : ''}
                </span>
                <span className="text-slate-400">{new Date(a.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
