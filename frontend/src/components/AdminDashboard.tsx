import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import type { AdminStatsDTO, CategoryDTO, OrderDTO, ProductDTO, UserProfileDTO } from '../types/shop.ts';
import { ORDER_STEPS, formatDate, formatInr } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';

interface AdminDashboardProps {
  user: UserProfileDTO | null;
  categories: CategoryDTO[];
  products: ProductDTO[];
  onSignIn: () => void;
  onCatalogMutated: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface AdminCustomerRow {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  role: string;
  createdAt: string;
  orderCount: number;
  totalSpentInr: number;
}

type AdminTab = 'overview' | 'products' | 'categories' | 'inventory' | 'orders' | 'customers';

const INPUT_CLS =
  'w-full px-3 py-2 text-sm bg-white dark:bg-[#111714] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA] placeholder:text-[#6B7771] dark:placeholder:text-[#6B7B74] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]';

export function AdminDashboard({
  user,
  categories,
  products,
  onSignIn,
  onCatalogMutated,
  onNotify,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<AdminStatsDTO | null>(null);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingProduct, setEditingProduct] = useState<ProductDTO | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [prodForm, setProdForm] = useState({
    categoryId: categories[0]?.id ?? 1,
    name: '',
    sku: '',
    description: '',
    priceInr: '4990',
    compareAtPriceInr: '',
    imageUrl: '',
    stockQty: '20',
    lowStockThreshold: '5',
    warehouseCode: 'IN-DEL-01',
    isFeatured: false,
    isBestSeller: false,
  });

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDesc, setNewCategoryDesc] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<number, number>>({});

  async function loadAdminData() {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const [sRes, oRes, cRes] = await Promise.all([
        authFetch('/api/admin/stats'),
        authFetch('/api/admin/orders'),
        authFetch('/api/admin/customers'),
      ]);
      if (sRes.status === 403) {
        setError('Admin access is required for this section.');
        return;
      }
      if (sRes.ok) {
        const d = (await sRes.json()) as { stats: AdminStatsDTO };
        setStats(d.stats);
      }
      if (oRes.ok) {
        const d = (await oRes.json()) as { orders: OrderDTO[] };
        setOrders(d.orders);
      }
      if (cRes.ok) {
        const d = (await cRes.json()) as { customers: AdminCustomerRow[] };
        setCustomers(d.customers);
      }
    } catch {
      setError('Unable to load admin metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAdminData();
  }, [user?.id, user?.role]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-6 py-24 text-center">
        <h1 className="text-3xl font-semibold text-[#141917] dark:text-[#E8ECEA]">Admin Portal</h1>
        <p className="mt-2 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
          Sign in with your administrator account to manage catalogue, inventory, orders, and customers.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 px-6 py-3 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B]"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  if (user.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-6 py-24 text-center">
        <h1 className="text-2xl font-semibold text-[#141917] dark:text-[#E8ECEA]">Access Restricted</h1>
        <p className="mt-2 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
          Your account ({user.email}) is registered as a customer. Admin privileges are required to edit inventory or orders.
        </p>
      </div>
    );
  }

  function openNewProductModal() {
    setEditingProduct(null);
    setProdForm({
      categoryId: categories[0]?.id ?? 1,
      name: '',
      sku: '',
      description: '',
      priceInr: '4990',
      compareAtPriceInr: '',
      imageUrl: '',
      stockQty: '20',
      lowStockThreshold: '5',
      warehouseCode: 'IN-DEL-01',
      isFeatured: false,
      isBestSeller: false,
    });
    setProductModalOpen(true);
  }

  function openEditProductModal(p: ProductDTO) {
    setEditingProduct(p);
    setProdForm({
      categoryId: p.categoryId,
      name: p.name,
      sku: p.sku,
      description: p.description,
      priceInr: String(p.priceInr),
      compareAtPriceInr: p.compareAtPriceInr ? String(p.compareAtPriceInr) : '',
      imageUrl: p.images[0] ?? '',
      stockQty: String(p.stockQty),
      lowStockThreshold: String(p.lowStockThreshold),
      warehouseCode: p.warehouseCode,
      isFeatured: p.isFeatured,
      isBestSeller: p.isBestSeller,
    });
    setProductModalOpen(true);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      categoryId: Number(prodForm.categoryId),
      name: prodForm.name,
      sku: prodForm.sku,
      description: prodForm.description,
      priceInr: Number(prodForm.priceInr),
      compareAtPriceInr: prodForm.compareAtPriceInr ? Number(prodForm.compareAtPriceInr) : null,
      images: prodForm.imageUrl.trim() ? [prodForm.imageUrl.trim()] : [],
      stockQty: Number(prodForm.stockQty),
      lowStockThreshold: Number(prodForm.lowStockThreshold),
      warehouseCode: prodForm.warehouseCode,
      isFeatured: prodForm.isFeatured,
      isBestSeller: prodForm.isBestSeller,
    };

    const url = editingProduct
      ? `/api/admin/products/${editingProduct.id}`
      : '/api/admin/products';
    const method = editingProduct ? 'PUT' : 'POST';

    const res = await authFetch(url, { method, body: JSON.stringify(payload) });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      onNotify(data.error ?? 'Could not save product.');
      return;
    }
    setProductModalOpen(false);
    onNotify(editingProduct ? 'Product updated.' : 'Product added to catalogue.');
    await onCatalogMutated();
    await loadAdminData();
  }

  async function handleDeleteProduct(id: number) {
    const res = await authFetch(`/api/admin/products/${id}`, { method: 'DELETE' });
    if (res.ok) {
      onNotify('Product deleted.');
      await onCatalogMutated();
      await loadAdminData();
    } else {
      onNotify('Could not delete product.');
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name: newCategoryName, description: newCategoryDesc }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      onNotify(data.error ?? 'Could not create category.');
      return;
    }
    setNewCategoryName('');
    setNewCategoryDesc('');
    onNotify('Category added.');
    await onCatalogMutated();
  }

  async function handleDeleteCategory(id: number) {
    const res = await authFetch(`/api/admin/categories/${id}`, { method: 'DELETE' });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      onNotify(data.error ?? 'Could not delete category.');
      return;
    }
    onNotify('Category deleted.');
    await onCatalogMutated();
  }

  async function handleSaveStock(product: ProductDTO) {
    const nextStock = stockDrafts[product.id] ?? product.stockQty;
    const res = await authFetch(`/api/admin/inventory/${product.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        stockQty: nextStock,
        lowStockThreshold: product.lowStockThreshold,
        warehouseCode: product.warehouseCode,
      }),
    });
    if (res.ok) {
      onNotify(`Stock updated for ${product.sku}.`);
      await onCatalogMutated();
      await loadAdminData();
    } else {
      onNotify('Failed to update stock.');
    }
  }

  async function handleUpdateOrder(orderId: number, status: string, trackingNumber?: string) {
    const res = await authFetch(`/api/admin/orders/${orderId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, trackingNumber: trackingNumber || undefined }),
    });
    if (res.ok) {
      onNotify('Order status updated.');
      await loadAdminData();
    } else {
      onNotify('Failed to update order.');
    }
  }

  const maxCategoryRevenue = Math.max(
    1,
    ...(stats?.revenueByCategory.map((c) => c.revenueInr) ?? [1]),
  );

  return (
    <div className="max-w-7xl mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D5DBD7] dark:border-[#2A3631] pb-6">
        <div>
          <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">Store Operations · {user.email}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA]">
            Admin Dashboard
          </h1>
        </div>
        <button
          type="button"
          onClick={openNewProductModal}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-xs font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      <div className="flex overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 bg-[#ECEFEE] dark:bg-[#161D1A] border border-transparent dark:border-[#2A3631] rounded-md">
          {(['overview', 'products', 'categories', 'inventory', 'orders', 'customers'] as AdminTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 text-xs font-medium rounded capitalize whitespace-nowrap shrink-0 transition-colors ${
                tab === t
                  ? 'bg-white dark:bg-[#24302B] text-[#141917] dark:text-[#E8ECEA] shadow-sm'
                  : 'text-[#4C5752] dark:text-[#9BA8A2] hover:text-[#141917] dark:hover:text-[#E8ECEA]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="p-4 bg-[#FDF2F2] dark:bg-[#2A1816] border border-[#E5B8B8] dark:border-[#6B332C] rounded text-sm text-[#8B2E24] dark:text-[#F09A90]">
          {error}
        </div>
      ) : null}

      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-5">
              <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">Gross Revenue</p>
              <p className="mt-2 text-2xl font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">
                {formatInr(stats?.totalRevenueInr ?? 0)}
              </p>
            </div>
            <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-5">
              <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">Total Orders</p>
              <p className="mt-2 text-2xl font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">
                {stats?.totalOrders ?? 0}
              </p>
            </div>
            <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-5">
              <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">Registered Customers</p>
              <p className="mt-2 text-2xl font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">
                {stats?.totalCustomers ?? 0}
              </p>
            </div>
            <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-5">
              <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">Low Stock SKUs</p>
              <p className="mt-2 text-2xl font-semibold text-[#B45A1C] dark:text-[#E08B4C] tabular-nums">
                {stats?.lowStockCount ?? 0}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6">
              <h2 className="text-base font-semibold text-[#141917] dark:text-[#E8ECEA]">Revenue by Category</h2>
              <div className="mt-5 space-y-3">
                {(stats?.revenueByCategory ?? []).map((row) => {
                  const widthPct = Math.max(2, (row.revenueInr / maxCategoryRevenue) * 100);
                  return (
                    <div key={row.category} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#141917] dark:text-[#E8ECEA] font-medium">{row.category}</span>
                        <span className="text-[#4C5752] dark:text-[#9BA8A2] tabular-nums">{formatInr(row.revenueInr)}</span>
                      </div>
                      <div className="h-2 bg-[#ECEFEE] dark:bg-[#24302B] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1D3D31] dark:bg-[#5FA086] rounded-full"
                          style={{ width: `${row.revenueInr > 0 ? widthPct : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {(stats?.totalOrders ?? 0) === 0 ? (
                  <p className="text-xs text-[#6B7771] dark:text-[#7B8A84] pt-2">
                    Revenue bars populate automatically as customer orders are completed.
                  </p>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6">
              <h2 className="text-base font-semibold text-[#141917] dark:text-[#E8ECEA]">Catalogue Snapshot</h2>
              <dl className="mt-4 divide-y divide-[#ECEFEE] dark:divide-[#24302B] text-sm">
                <div className="py-3 flex justify-between">
                  <dt className="text-[#4C5752] dark:text-[#9BA8A2]">Active Products</dt>
                  <dd className="font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">{products.length}</dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-[#4C5752] dark:text-[#9BA8A2]">Categories</dt>
                  <dd className="font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">{categories.length}</dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-[#4C5752] dark:text-[#9BA8A2]">Verified Paid Orders</dt>
                  <dd className="font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">{stats?.paidOrders ?? 0}</dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-[#4C5752] dark:text-[#9BA8A2]">Pending Fulfilment</dt>
                  <dd className="font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">{stats?.pendingOrdersCount ?? 0}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md overflow-x-auto">
          <table className="w-full text-sm text-left min-w-[760px]">
            <thead className="bg-[#F6F7F6] dark:bg-[#111714] border-b border-[#D5DBD7] dark:border-[#2A3631] text-xs text-[#4C5752] dark:text-[#9BA8A2]">
              <tr>
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium">SKU</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium text-right">Price</th>
                <th className="py-3 px-4 font-medium text-right">Stock</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFEE] dark:divide-[#24302B]">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-[#FAFBFA] dark:hover:bg-[#1B2420]">
                  <td className="py-3 px-4 font-medium text-[#141917] dark:text-[#E8ECEA]">{p.name}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#4C5752] dark:text-[#9BA8A2]">{p.sku}</td>
                  <td className="py-3 px-4 text-[#4C5752] dark:text-[#9BA8A2]">{p.categoryName}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium text-[#141917] dark:text-[#E8ECEA]">{formatInr(p.priceInr)}</td>
                  <td className={`py-3 px-4 text-right tabular-nums ${p.stockQty <= p.lowStockThreshold ? 'text-[#B45A1C] dark:text-[#E08B4C] font-semibold' : 'text-[#141917] dark:text-[#E8ECEA]'}`}>
                    {p.stockQty}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => openEditProductModal(p)} aria-label={`Edit ${p.name}`} className="p-1.5 text-[#4C5752] dark:text-[#9BA8A2] hover:text-[#141917] dark:hover:text-[#E8ECEA]">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => void handleDeleteProduct(p.id)} aria-label={`Delete ${p.name}`} className="p-1.5 text-[#4C5752] dark:text-[#9BA8A2] hover:text-[#8B2E24] dark:hover:text-[#E58D82]">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md divide-y divide-[#ECEFEE] dark:divide-[#24302B]">
            {categories.map((c) => (
              <div key={c.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA]">{c.name}</p>
                  <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">
                    {c.slug} · {c.productCount ?? 0} products
                  </p>
                </div>
                <button type="button" onClick={() => void handleDeleteCategory(c.id)} aria-label={`Delete ${c.name}`} className="p-1.5 text-[#6B7771] dark:text-[#7B8A84] hover:text-[#8B2E24] dark:hover:text-[#E58D82]">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAddCategory}
            className="lg:col-span-5 bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6 space-y-4 self-start"
          >
            <h2 className="text-base font-semibold text-[#141917] dark:text-[#E8ECEA]">New Category</h2>
            <input required type="text" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} placeholder="e.g., Crampons & Axes" className={INPUT_CLS} />
            <textarea rows={3} value={newCategoryDesc} onChange={(e) => setNewCategoryDesc(e.target.value)} placeholder="Short description" className={INPUT_CLS} />
            <button type="submit" className="w-full py-2.5 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B]">
              Add Category
            </button>
          </form>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md overflow-x-auto">
          <table className="w-full text-sm text-left min-w-[700px]">
            <thead className="bg-[#F6F7F6] dark:bg-[#111714] border-b border-[#D5DBD7] dark:border-[#2A3631] text-xs text-[#4C5752] dark:text-[#9BA8A2]">
              <tr>
                <th className="py-3 px-4 font-medium">SKU</th>
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium">Warehouse</th>
                <th className="py-3 px-4 font-medium text-right">Threshold</th>
                <th className="py-3 px-4 font-medium text-right">Available Qty</th>
                <th className="py-3 px-4 font-medium text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFEE] dark:divide-[#24302B]">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-mono text-xs text-[#4C5752] dark:text-[#9BA8A2]">{p.sku}</td>
                  <td className="py-3 px-4 font-medium text-[#141917] dark:text-[#E8ECEA]">{p.name}</td>
                  <td className="py-3 px-4 text-xs text-[#4C5752] dark:text-[#9BA8A2]">{p.warehouseCode}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#4C5752] dark:text-[#9BA8A2]">{p.lowStockThreshold}</td>
                  <td className="py-3 px-4 text-right">
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={stockDrafts[p.id] ?? p.stockQty}
                      onChange={(e) => setStockDrafts((prev) => ({ ...prev, [p.id]: Math.max(0, Number(e.target.value)) }))}
                      className="w-20 px-2 py-1 text-right text-sm bg-white dark:bg-[#111714] border border-[#D5DBD7] dark:border-[#2A3631] rounded tabular-nums text-[#141917] dark:text-[#E8ECEA]"
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button type="button" onClick={() => void handleSaveStock(p)} className="px-3 py-1.5 text-xs font-medium bg-[#1D3D31] dark:bg-[#2C5E4B] text-white rounded hover:bg-[#152E24] dark:hover:bg-[#36725B]">
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'orders' && (
        <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md overflow-x-auto">
          {loading ? (
            <div className="p-6 text-sm text-[#4C5752] dark:text-[#9BA8A2]">Loading orders...</div>
          ) : orders.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#4C5752] dark:text-[#9BA8A2]">No customer orders yet.</div>
          ) : (
            <table className="w-full text-sm text-left min-w-[820px]">
              <thead className="bg-[#F6F7F6] dark:bg-[#111714] border-b border-[#D5DBD7] dark:border-[#2A3631] text-xs text-[#4C5752] dark:text-[#9BA8A2]">
                <tr>
                  <th className="py-3 px-4 font-medium">Order</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Payment</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium">Fulfilment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFEE] dark:divide-[#24302B]">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs font-medium text-[#141917] dark:text-[#E8ECEA]">{o.orderNumber}</p>
                      <p className="text-xs text-[#6B7771] dark:text-[#7B8A84]">{formatDate(o.createdAt)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#141917] dark:text-[#E8ECEA]">{o.customerName || o.shippingSnapshot.recipientName}</p>
                      <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">{o.customerEmail}</p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-medium text-[#141917] dark:text-[#E8ECEA]">{o.paymentMethod}</span>
                      <span className="text-[#4C5752] dark:text-[#9BA8A2]"> · {o.paymentStatus}</span>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium text-[#141917] dark:text-[#E8ECEA]">
                      {formatInr(o.totalInr)}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={o.status}
                        onChange={(e) => void handleUpdateOrder(o.id, e.target.value, o.trackingNumber ?? undefined)}
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#111714] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA]"
                      >
                        {[...ORDER_STEPS, 'CANCELLED'].map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'customers' && (
        <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md overflow-x-auto">
          <table className="w-full text-sm text-left min-w-[680px]">
            <thead className="bg-[#F6F7F6] dark:bg-[#111714] border-b border-[#D5DBD7] dark:border-[#2A3631] text-xs text-[#4C5752] dark:text-[#9BA8A2]">
              <tr>
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Email</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium text-right">Orders</th>
                <th className="py-3 px-4 font-medium text-right">Total Spent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFEE] dark:divide-[#24302B]">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="py-3 px-4 font-medium text-[#141917] dark:text-[#E8ECEA]">{c.fullName || '—'}</td>
                  <td className="py-3 px-4 text-[#4C5752] dark:text-[#9BA8A2]">{c.email}</td>
                  <td className="py-3 px-4 capitalize text-xs text-[#4C5752] dark:text-[#9BA8A2]">{c.role}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#141917] dark:text-[#E8ECEA]">{c.orderCount}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium text-[#141917] dark:text-[#E8ECEA]">
                    {formatInr(c.totalSpentInr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#141917]/55 dark:bg-black/70" onClick={() => setProductModalOpen(false)} />
          <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#161D1A] rounded-md border border-[#D5DBD7] dark:border-[#2A3631] shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#141917] dark:text-[#E8ECEA]">
                {editingProduct ? 'Edit Product' : 'Add Product'}
              </h2>
              <button type="button" onClick={() => setProductModalOpen(false)} className="p-1.5 rounded text-[#4C5752] dark:text-[#9BA8A2] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Category</label>
                <select value={prodForm.categoryId} onChange={(e) => setProdForm((f) => ({ ...f, categoryId: Number(e.target.value) }))} className={INPUT_CLS}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Name</label>
                  <input required type="text" value={prodForm.name} onChange={(e) => setProdForm((f) => ({ ...f, name: e.target.value }))} className={INPUT_CLS} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">SKU</label>
                  <input required type="text" value={prodForm.sku} onChange={(e) => setProdForm((f) => ({ ...f, sku: e.target.value }))} className={`${INPUT_CLS} font-mono`} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Description</label>
                <textarea required minLength={10} rows={3} value={prodForm.description} onChange={(e) => setProdForm((f) => ({ ...f, description: e.target.value }))} className={INPUT_CLS} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Price (INR)</label>
                  <input required type="number" min={1} value={prodForm.priceInr} onChange={(e) => setProdForm((f) => ({ ...f, priceInr: e.target.value }))} className={`${INPUT_CLS} tabular-nums`} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Compare-at</label>
                  <input type="number" min={1} value={prodForm.compareAtPriceInr} onChange={(e) => setProdForm((f) => ({ ...f, compareAtPriceInr: e.target.value }))} className={`${INPUT_CLS} tabular-nums`} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Stock Qty</label>
                  <input required type="number" min={0} value={prodForm.stockQty} onChange={(e) => setProdForm((f) => ({ ...f, stockQty: e.target.value }))} className={`${INPUT_CLS} tabular-nums`} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Image URL (optional S3 / asset path)</label>
                <input type="text" value={prodForm.imageUrl} onChange={(e) => setProdForm((f) => ({ ...f, imageUrl: e.target.value }))} placeholder="https://... or /src/assets/images/..." className={INPUT_CLS} />
              </div>
              <div className="flex gap-5 pt-1 text-xs text-[#141917] dark:text-[#E8ECEA]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={prodForm.isFeatured} onChange={(e) => setProdForm((f) => ({ ...f, isFeatured: e.target.checked }))} className="accent-[#1D3D31]" />
                  Featured on homepage
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={prodForm.isBestSeller} onChange={(e) => setProdForm((f) => ({ ...f, isBestSeller: e.target.checked }))} className="accent-[#1D3D31]" />
                  Best seller
                </label>
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button type="button" onClick={() => setProductModalOpen(false)} className="px-4 py-2 border border-[#D5DBD7] dark:border-[#2A3631] rounded text-xs font-medium text-[#141917] dark:text-[#E8ECEA]">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white rounded text-xs font-medium hover:bg-[#152E24] dark:hover:bg-[#36725B]">
                  {editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
