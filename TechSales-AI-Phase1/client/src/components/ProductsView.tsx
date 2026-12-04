import { Archive, Download, Edit2, FileSpreadsheet, Plus, Search, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest } from '../api';
import type { ProductItem } from '../types';
import { InfoTooltip, StatusBadge } from './Tooltip';

const CATEGORIES = [
  'Laptops',
  'Desktops',
  'Processors',
  'Motherboards',
  'RAM',
  'SSDs',
  'Graphics Cards',
  'Monitors',
  'Computer Accessories',
];

export function ProductsView() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [importResult, setImportResult] = useState<{ importedCount: number; errors: Array<{ rowNumber: number; message: string }> } | null>(null);

  const [modalProduct, setModalProduct] = useState<Partial<ProductItem> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (category !== 'All') params.set('category', category);
      if (includeArchived) params.set('includeArchived', '1');
      const res = await apiRequest<{ products: ProductItem[] }>(`/api/products?${params.toString()}`);
      setProducts(res.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [category, includeArchived]);

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!modalProduct) return;
    setError('');
    try {
      const payload = {
        name: modalProduct.name || '',
        brand: modalProduct.brand || '',
        model: modalProduct.model || '',
        category: modalProduct.category || 'Laptops',
        specifications: modalProduct.specifications || '',
        sellingPrice: Number(modalProduct.selling_price),
        stockQuantity: Number(modalProduct.stock_quantity ?? 0),
      };
      if (modalProduct.id) {
        await apiRequest(`/api/products/${modalProduct.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      } else {
        await apiRequest('/api/products', { method: 'POST', body: JSON.stringify(payload) });
      }
      setModalProduct(null);
      await fetchProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product');
    }
  };

  const handleArchive = async (id: string) => {
    await apiRequest(`/api/products/${id}/archive`, { method: 'POST' });
    await fetchProducts();
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setImportResult(null);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await apiRequest<{ importedCount: number; errors: Array<{ rowNumber: number; message: string }> }>(
        '/api/products/import',
        { method: 'POST', body: formData }
      );
      setImportResult(res);
      await fetchProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 flex items-center">
            Product Catalogue
            <InfoTooltip text="Keep your laptops, desktops, and PC parts organized. Out-of-stock products are clearly marked and never recommended as available." />
          </h2>
          <p className="text-sm text-slate-500">Manage inventory, prices, and bulk Excel imports.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => (window.location.href = '/api/products/template')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Sample Template
          </button>
          <input ref={fileInputRef} type="file" accept=".xlsx" onChange={handleImportFile} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Upload className="w-4 h-4" />
            Bulk Import (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => (window.location.href = '/api/products/export')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() =>
              setModalProduct({
                name: '',
                brand: '',
                model: '',
                category: 'Laptops',
                specifications: '',
                selling_price: 0,
                stock_quantity: 1,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

      {importResult && (
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm text-sm space-y-2">
          <div className="font-semibold text-navy-900">
            Excel Import Complete: {importResult.importedCount} product(s) added.
          </div>
          {importResult.errors.length > 0 && (
            <div className="text-xs text-red-700 bg-red-50 p-3 rounded-lg space-y-1">
              <div className="font-semibold">Rows with errors (skipped):</div>
              {importResult.errors.map((err, i) => (
                <div key={i}>
                  Row {err.rowNumber}: {err.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search & Category */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row gap-3 items-center">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchProducts()}
            placeholder="Search by product name, brand, model, or specs..."
            className="w-full pl-10 pr-20 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-navy-600"
          />
          <button
            type="button"
            onClick={fetchProducts}
            className="absolute right-1.5 top-1.5 px-3 py-1 rounded-lg bg-navy-900 text-white text-xs font-medium"
          >
            Search
          </button>
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full sm:w-52 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="rounded border-slate-300"
          />
          Show Archived
        </label>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-500 text-sm">Loading products...</div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-sm">
            Your product catalogue is empty. Click <strong>Add Product</strong> or use <strong>Bulk Import (.xlsx)</strong>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3.5 px-4">ID</th>
                  <th className="py-3.5 px-4">Product</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Specifications</th>
                  <th className="py-3.5 px-4">Price (INR)</th>
                  <th className="py-3.5 px-4">Stock</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="py-3.5 px-4 font-medium text-navy-900 whitespace-nowrap">{p.product_code}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        {p.brand} • {p.model}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">{p.category}</td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">{p.specifications || '—'}</td>
                    <td className="py-3.5 px-4 font-semibold text-navy-900 whitespace-nowrap">
                      ₹{p.selling_price.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={p.availability} />
                        <span className="text-xs text-slate-500">({p.stock_quantity})</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setModalProduct({ ...p })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-800 text-xs font-medium"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchive(p.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium"
                      >
                        <Archive className="w-3.5 h-3.5" /> {p.is_archived ? 'Restore' : 'Archive'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Product Modal */}
      {modalProduct && (
        <div className="fixed inset-0 z-50 bg-navy-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-navy-900">
                {modalProduct.id ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setModalProduct(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product Name</label>
                <input
                  required
                  value={modalProduct.name || ''}
                  onChange={(e) => setModalProduct({ ...modalProduct, name: e.target.value })}
                  placeholder="e.g. HP Pavilion 15"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Brand</label>
                  <input
                    required
                    value={modalProduct.brand || ''}
                    onChange={(e) => setModalProduct({ ...modalProduct, brand: e.target.value })}
                    placeholder="HP"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Model</label>
                  <input
                    required
                    value={modalProduct.model || ''}
                    onChange={(e) => setModalProduct({ ...modalProduct, model: e.target.value })}
                    placeholder="15-eg2009TU"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={modalProduct.category || 'Laptops'}
                  onChange={(e) => setModalProduct({ ...modalProduct, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Specifications</label>
                <input
                  value={modalProduct.specifications || ''}
                  onChange={(e) => setModalProduct({ ...modalProduct, specifications: e.target.value })}
                  placeholder="Intel i5 12th Gen, 16GB RAM, 512GB SSD"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price (₹)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={modalProduct.selling_price ?? ''}
                    onChange={(e) => setModalProduct({ ...modalProduct, selling_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Stock Quantity</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={modalProduct.stock_quantity ?? 0}
                    onChange={(e) => setModalProduct({ ...modalProduct, stock_quantity: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalProduct(null)}
                  className="px-4 py-2 text-sm text-slate-600"
                >
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold">
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
