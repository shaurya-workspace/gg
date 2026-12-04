import { AlertCircle, Download, Plus, Search, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api';
import type { EnquiryItem } from '../types';
import { InfoTooltip, StatusBadge } from './Tooltip';

const STATUSES = ['New Enquiry', 'Hot Lead', 'Follow-up Pending', 'Quotation Sent', 'Converted', 'Lost Lead'];

export function EnquiriesView() {
  const [enquiries, setEnquiries] = useState<EnquiryItem[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [brandFilter, setBrandFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EnquiryItem | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState('');

  // Add form state
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newProduct, setNewProduct] = useState('Laptop');
  const [newBrand, setNewBrand] = useState('');
  const [newConfig, setNewConfig] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newQty, setNewQty] = useState('1');

  const fetchEnquiries = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (brandFilter !== 'All') params.set('brand', brandFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await apiRequest<{ enquiries: EnquiryItem[]; brands: string[] }>(
        `/api/enquiries?${params.toString()}`
      );
      setEnquiries(res.enquiries);
      setBrands(res.brands);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load enquiries');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEnquiries();
  }, [statusFilter, brandFilter, dateFrom, dateTo]);

  const handleDownloadExcel = (scope: 'all' | 'today' | 'filtered') => {
    const params = new URLSearchParams({ scope });
    if (scope === 'filtered') {
      if (search) params.set('search', search);
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (brandFilter !== 'All') params.set('brand', brandFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
    }
    window.location.href = `/api/enquiries/export?${params.toString()}`;
  };

  const handleCreateEnquiry = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          customerName: newName,
          phone: newPhone,
          productRequirement: newProduct,
          preferredBrand: newBrand,
          configuration: newConfig,
          budget: newBudget,
          quantity: Number(newQty) || 1,
        }),
      });
      setShowAdd(false);
      setNewName('');
      setNewPhone('');
      setNewBrand('');
      setNewConfig('');
      setNewBudget('');
      await fetchEnquiries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create enquiry');
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError('');
    try {
      await apiRequest(`/api/enquiries/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editing.status,
          preferredBrand: editing.preferred_brand,
          model: editing.model,
          configuration: editing.configuration,
          budget: editing.budget,
          quantity: editing.quantity,
          nextFollowUpDate: editing.next_follow_up_date || null,
          orderValue: editing.order_value,
          lostSaleReason: editing.lost_sale_reason,
          needsReview: false,
          reviewReason: null,
        }),
      });
      setEditing(null);
      await fetchEnquiries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update enquiry');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 flex items-center">
            Customer Enquiries
            <InfoTooltip text="Every enquiry captured from WhatsApp or entered manually is stored here. Excel exports are colour-coded by status and protected against formula injection." />
          </h2>
          <p className="text-sm text-slate-500">Search, filter, update lead status, and download Excel reports.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleDownloadExcel('today')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            Today's Excel
          </button>
          <button
            type="button"
            onClick={() => handleDownloadExcel('filtered')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            Filtered Excel
          </button>
          <button
            type="button"
            onClick={() => handleDownloadExcel('all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
          >
            <Download className="w-4 h-4" />
            Download All (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Enquiry
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchEnquiries()}
            placeholder="Search customer, phone, ID, model..."
            className="w-full pl-10 pr-20 py-2 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-navy-600 outline-none"
          />
          <button
            type="button"
            onClick={fetchEnquiries}
            className="absolute right-1.5 top-1.5 px-3 py-1 rounded-lg bg-navy-900 text-white text-xs font-medium"
          >
            Search
          </button>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="All">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="All">All Brands</option>
          {brands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From Date"
            className="w-1/2 px-2.5 py-2 rounded-xl border border-slate-300 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To Date"
            className="w-1/2 px-2.5 py-2 rounded-xl border border-slate-300 text-xs"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-500 text-sm">Loading enquiries...</div>
        ) : enquiries.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-sm">
            No enquiries match your current filters. Try clearing filters or sending a test message in Conversations.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Enquiry ID</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Requirement</th>
                  <th className="py-3.5 px-4">Budget & Qty</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Follow-up</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {enquiries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-semibold text-navy-900">{e.enquiry_code}</div>
                      <div className="text-xs text-slate-400">
                        {e.enquiry_date} • {e.enquiry_time.slice(0, 5)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{e.customer_name}</div>
                      <div className="text-xs text-slate-500">{e.customer_phone}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800">
                        {e.product_requirement || 'General'} {e.preferred_brand ? `• ${e.preferred_brand}` : ''}{' '}
                        {e.model ? `• ${e.model}` : ''}
                      </div>
                      <div className="text-xs text-slate-500 line-clamp-1">{e.configuration || e.conversation_summary}</div>
                      {e.needs_review === 1 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-semibold mt-0.5">
                          <AlertCircle className="w-3 h-3" /> Needs Clarification
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="text-slate-800">{e.budget || '—'}</div>
                      <div className="text-xs text-slate-500">{e.quantity ? `Qty: ${e.quantity}` : ''}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={e.status} />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600">
                      {e.next_follow_up_date || 'Not scheduled'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditing({ ...e })}
                        className="px-3 py-1.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-800 text-xs font-semibold"
                      >
                        Update
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-navy-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-navy-900">Add Manual Enquiry</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateEnquiry} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name</label>
                  <input
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                  <input
                    required
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Product</label>
                  <input
                    value={newProduct}
                    onChange={(e) => setNewProduct(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Brand</label>
                  <input
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    placeholder="HP, Dell, Lenovo..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Configuration</label>
                <input
                  value={newConfig}
                  onChange={(e) => setNewConfig(e.target.value)}
                  placeholder="i5, 16GB RAM, 512GB SSD"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Budget</label>
                  <input
                    value={newBudget}
                    onChange={(e) => setNewBudget(e.target.value)}
                    placeholder="₹50,000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm text-slate-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold">
                  Save Enquiry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-navy-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-navy-900">
                Update {editing.enquiry_code} — {editing.customer_name}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={editing.status}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Next Follow-up Date</label>
                  <input
                    type="date"
                    value={editing.next_follow_up_date || ''}
                    onChange={(e) => setEditing({ ...editing, next_follow_up_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Brand</label>
                  <input
                    value={editing.preferred_brand || ''}
                    onChange={(e) => setEditing({ ...editing, preferred_brand: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Budget</label>
                  <input
                    value={editing.budget || ''}
                    onChange={(e) => setEditing({ ...editing, budget: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              {editing.status === 'Converted' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Order Value (₹)</label>
                  <input
                    type="number"
                    value={editing.order_value ?? ''}
                    onChange={(e) =>
                      setEditing({ ...editing, order_value: e.target.value ? Number(e.target.value) : null })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}
              {editing.status === 'Lost Lead' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Lost Sale Reason</label>
                  <input
                    value={editing.lost_sale_reason || ''}
                    onChange={(e) => setEditing({ ...editing, lost_sale_reason: e.target.value })}
                    placeholder="e.g. Price higher than competitor"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-slate-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
