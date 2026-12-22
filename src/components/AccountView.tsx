import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AddressDTO, OrderDTO, ProductDTO, UserProfileDTO } from '../types/shop.ts';
import { ORDER_STATUS_LABEL, ORDER_STEPS, formatDate, formatInr } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';
import { ProductCard } from './ProductCard.tsx';

interface AccountViewProps {
  initialTab: 'orders' | 'profile' | 'wishlist';
  user: UserProfileDTO | null;
  wishlistIds: Set<number>;
  onSignIn: () => void;
  onSignOut: () => void;
  onProfileUpdated: (user: UserProfileDTO) => void;
  onOpenProduct: (slug: string) => void;
  onAddToCart: (product: ProductDTO) => void;
  onToggleWishlist: (productId: number) => void;
  onNotify: (msg: string) => void;
}

export function AccountView({
  initialTab,
  user,
  wishlistIds,
  onSignIn,
  onSignOut,
  onProfileUpdated,
  onOpenProduct,
  onAddToCart,
  onToggleWishlist,
  onNotify,
}: AccountViewProps) {
  const [tab, setTab] = useState<'orders' | 'profile' | 'wishlist'>(initialTab);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [addresses, setAddresses] = useState<AddressDTO[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newAddr, setNewAddr] = useState({
    label: 'Home',
    recipientName: '',
    phone: '',
    line1: '',
    city: '',
    state: 'Uttarakhand',
    pincode: '',
  });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setFullName(user?.fullName ?? '');
    setPhone(user?.phone ?? '');
  }, [user]);

  async function refreshAccountData() {
    if (!user) return;
    setLoading(true);
    try {
      const [ordRes, addrRes, wishRes] = await Promise.all([
        authFetch('/api/orders'),
        authFetch('/api/addresses'),
        authFetch('/api/wishlist'),
      ]);
      if (ordRes.ok) {
        const d = (await ordRes.json()) as { orders: OrderDTO[] };
        setOrders(d.orders);
      }
      if (addrRes.ok) {
        const d = (await addrRes.json()) as { addresses: AddressDTO[] };
        setAddresses(d.addresses);
      }
      if (wishRes.ok) {
        const d = (await wishRes.json()) as { items: ProductDTO[] };
        setWishlistProducts(d.items);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshAccountData();
  }, [user?.id, wishlistIds.size]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-6 py-24 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-[#141917]">
          Sign in to Zanskar Gear
        </h1>
        <p className="mt-3 text-sm text-[#4C5752]">
          View your orders, track deliveries across India, manage saved addresses, and sync your wishlist.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-8 px-6 py-3 bg-[#1D3D31] text-white text-sm font-medium rounded hover:bg-[#152E24] transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, phone }),
      });
      const data = (await res.json()) as { user?: UserProfileDTO; error?: string };
      if (!res.ok || !data.user) {
        onNotify(data.error ?? 'Could not save profile.');
      } else {
        onProfileUpdated(data.user);
        onNotify('Profile updated.');
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    const res = await authFetch('/api/addresses', {
      method: 'POST',
      body: JSON.stringify(newAddr),
    });
    const data = (await res.json()) as { address?: AddressDTO; error?: string };
    if (!res.ok) {
      onNotify(data.error ?? 'Could not add address.');
      return;
    }
    setNewAddr({
      label: 'Home',
      recipientName: '',
      phone: '',
      line1: '',
      city: '',
      state: 'Uttarakhand',
      pincode: '',
    });
    onNotify('Address saved.');
    void refreshAccountData();
  }

  async function handleDeleteAddress(id: number) {
    const res = await authFetch(`/api/addresses/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      onNotify('Address removed.');
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 md:py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D5DBD7] pb-6">
        <div>
          <p className="text-xs text-[#4C5752]">
            {user.role === 'admin' ? 'Administrator Account' : 'Member Account'} · {user.email}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#141917]">
            {user.fullName || 'Your Account'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="px-4 py-2 text-xs font-medium border border-[#D5DBD7] bg-white text-[#141917] rounded hover:bg-[#ECEFEE] self-start sm:self-auto"
        >
          Sign Out
        </button>
      </div>

      {/* Segmented interactive tabs */}
      <div className="mt-6 inline-flex items-center gap-1 p-1 bg-[#ECEFEE] rounded-md">
        {(['orders', 'profile', 'wishlist'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap shrink-0 ${
              tab === t
                ? 'bg-white text-[#141917] shadow-sm'
                : 'text-[#4C5752] hover:text-[#141917]'
            }`}
          >
            {t === 'orders' ? `Orders (${orders.length})` : t === 'wishlist' ? `Wishlist (${wishlistProducts.length})` : 'Profile & Addresses'}
          </button>
        ))}
      </div>

      <div className="mt-8">
        {loading && orders.length === 0 && addresses.length === 0 ? (
          <div className="py-12 text-sm text-[#4C5752]">Loading your account details...</div>
        ) : null}

        {tab === 'orders' ? (
          orders.length === 0 ? (
            <div className="py-16 text-center bg-white border border-[#D5DBD7] rounded-md">
              <p className="text-base font-medium text-[#141917]">No orders yet</p>
              <p className="mt-1 text-sm text-[#4C5752]">
                Orders you place with Razorpay or Cash on Delivery will appear here with live tracking.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {orders.map((order) => {
                const activeIdx = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
                const isCancelled = order.status === 'CANCELLED';
                return (
                  <article key={order.id} className="bg-white border border-[#D5DBD7] rounded-md overflow-hidden">
                    <div className="px-6 py-4 bg-[#F6F7F6] border-b border-[#D5DBD7] flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[#4C5752]">
                        <span>
                          Order <strong className="font-mono text-[#141917]">{order.orderNumber}</strong>
                        </span>
                        <span>Placed {formatDate(order.createdAt)}</span>
                        <span>
                          Payment:{' '}
                          <strong className={order.paymentStatus === 'PAID' ? 'text-[#1D3D31]' : 'text-[#141917]'}>
                            {order.paymentMethod} · {order.paymentStatus}
                          </strong>
                        </span>
                      </div>
                      <span className="text-sm font-semibold text-[#141917] tabular-nums">
                        {formatInr(order.totalInr)}
                      </span>
                    </div>

                    <div className="p-6 space-y-6">
                      {/* Order Tracking Timeline */}
                      {isCancelled ? (
                        <p className="text-sm font-medium text-[#8B2E24]">Order Cancelled</p>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#141917]">
                              Status: {ORDER_STATUS_LABEL[order.status] ?? order.status}
                            </span>
                            {order.trackingNumber ? (
                              <span className="font-mono text-[#4C5752]">
                                Tracking: {order.trackingNumber}
                              </span>
                            ) : null}
                          </div>
                          <div className="grid grid-cols-5 gap-2">
                            {ORDER_STEPS.map((step, idx) => {
                              const done = idx <= activeIdx;
                              return (
                                <div key={step} className="space-y-1.5">
                                  <div
                                    className={`h-1.5 rounded-full ${
                                      done ? 'bg-[#1D3D31]' : 'bg-[#D5DBD7]'
                                    }`}
                                  />
                                  <p
                                    className={`text-[11px] truncate ${
                                      done ? 'text-[#141917] font-medium' : 'text-[#6B7771]'
                                    }`}
                                  >
                                    {ORDER_STATUS_LABEL[step]}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="divide-y divide-[#ECEFEE]">
                        {order.items.map((item) => (
                          <div key={item.id} className="py-2.5 flex items-center justify-between text-sm">
                            <div>
                              <span className="font-medium text-[#141917]">{item.productName}</span>
                              <span className="ml-2 text-xs text-[#4C5752] tabular-nums">
                                × {item.quantity}
                              </span>
                            </div>
                            <span className="tabular-nums text-[#141917]">
                              {formatInr(item.lineTotalInr)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : null}

        {tab === 'profile' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5">
              <form
                onSubmit={handleSaveProfile}
                className="bg-white border border-[#D5DBD7] rounded-md p-6 space-y-4"
              >
                <h2 className="text-base font-semibold text-[#141917]">Contact Details</h2>
                <div>
                  <label className="block text-xs font-medium text-[#141917] mb-1">Full Name</label>
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#141917] mb-1">Email</label>
                  <input
                    disabled
                    type="email"
                    value={user.email}
                    className="w-full px-3 py-2 text-sm border border-[#ECEFEE] bg-[#F6F7F6] text-[#4C5752] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#141917] mb-1">Phone</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 bg-[#1D3D31] text-white text-sm font-medium rounded hover:bg-[#152E24]"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white border border-[#D5DBD7] rounded-md p-6 space-y-4">
                <h2 className="text-base font-semibold text-[#141917]">Saved Addresses</h2>
                {addresses.length === 0 ? (
                  <p className="text-sm text-[#4C5752]">No saved shipping addresses yet.</p>
                ) : (
                  <div className="divide-y divide-[#ECEFEE]">
                    {addresses.map((addr) => (
                      <div key={addr.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="text-sm">
                          <p className="font-semibold text-[#141917]">
                            {addr.label} · {addr.recipientName}
                            {addr.isDefault ? (
                              <span className="ml-2 text-xs font-normal text-[#1D3D31]">Default</span>
                            ) : null}
                          </p>
                          <p className="text-xs text-[#4C5752] mt-0.5">
                            {addr.line1}
                            {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} — {addr.pincode}
                          </p>
                          <p className="text-xs text-[#4C5752]">{addr.phone}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAddress(addr.id)}
                          aria-label="Delete address"
                          className="p-1.5 text-[#6B7771] hover:text-[#8B2E24]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleAddAddress} className="pt-4 border-t border-[#ECEFEE] grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <h3 className="sm:col-span-2 text-sm font-semibold text-[#141917]">Add Address</h3>
                  <input
                    required
                    type="text"
                    value={newAddr.label}
                    onChange={(e) => setNewAddr((p) => ({ ...p, label: e.target.value }))}
                    placeholder="Label (Home / Office)"
                    className="px-3 py-2 text-sm border border-[#D5DBD7] rounded"
                  />
                  <input
                    required
                    type="text"
                    value={newAddr.recipientName}
                    onChange={(e) => setNewAddr((p) => ({ ...p, recipientName: e.target.value }))}
                    placeholder="Recipient name"
                    className="px-3 py-2 text-sm border border-[#D5DBD7] rounded"
                  />
                  <input
                    required
                    type="tel"
                    value={newAddr.phone}
                    onChange={(e) => setNewAddr((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="Phone"
                    className="px-3 py-2 text-sm border border-[#D5DBD7] rounded"
                  />
                  <input
                    required
                    pattern="\d{6}"
                    maxLength={6}
                    type="text"
                    value={newAddr.pincode}
                    onChange={(e) => setNewAddr((p) => ({ ...p, pincode: e.target.value }))}
                    placeholder="6-digit PIN code"
                    className="px-3 py-2 text-sm border border-[#D5DBD7] rounded font-mono"
                  />
                  <input
                    required
                    type="text"
                    value={newAddr.line1}
                    onChange={(e) => setNewAddr((p) => ({ ...p, line1: e.target.value }))}
                    placeholder="Street address"
                    className="sm:col-span-2 px-3 py-2 text-sm border border-[#D5DBD7] rounded"
                  />
                  <input
                    required
                    type="text"
                    value={newAddr.city}
                    onChange={(e) => setNewAddr((p) => ({ ...p, city: e.target.value }))}
                    placeholder="City"
                    className="px-3 py-2 text-sm border border-[#D5DBD7] rounded"
                  />
                  <input
                    required
                    type="text"
                    value={newAddr.state}
                    onChange={(e) => setNewAddr((p) => ({ ...p, state: e.target.value }))}
                    placeholder="State"
                    className="px-3 py-2 text-sm border border-[#D5DBD7] rounded"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 py-2.5 bg-[#1D3D31] text-white text-sm font-medium rounded hover:bg-[#152E24]"
                  >
                    Save Address
                  </button>
                </form>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'wishlist' ? (
          wishlistProducts.length === 0 ? (
            <div className="py-16 text-center bg-white border border-[#D5DBD7] rounded-md">
              <p className="text-base font-medium text-[#141917]">No saved gear yet</p>
              <p className="mt-1 text-sm text-[#4C5752]">
                Tap the heart icon on any product to build your trek kit list.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {wishlistProducts.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  isWishlisted={true}
                  onOpen={onOpenProduct}
                  onAddToCart={onAddToCart}
                  onToggleWishlist={onToggleWishlist}
                />
              ))}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
