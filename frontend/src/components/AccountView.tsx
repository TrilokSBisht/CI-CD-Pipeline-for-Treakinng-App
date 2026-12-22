import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun, Trash2 } from 'lucide-react';
import type { AddressDTO, OrderDTO, ProductDTO, UserProfileDTO } from '../types/shop.ts';
import type { ThemePreference } from '../lib/theme.ts';
import { ORDER_STATUS_LABEL, ORDER_STEPS, formatDate, formatInr } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';
import { ProductCard } from './ProductCard.tsx';

interface AccountViewProps {
  initialTab: 'orders' | 'profile' | 'wishlist' | 'settings';
  user: UserProfileDTO | null;
  wishlistIds: Set<number>;
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onProfileUpdated: (user: UserProfileDTO) => void;
  onOpenProduct: (slug: string) => void;
  onAddToCart: (product: ProductDTO) => void;
  onToggleWishlist: (productId: number) => void;
  onNotify: (msg: string) => void;
}

const INPUT_CLS =
  'w-full px-3 py-2 text-sm bg-white dark:bg-[#111714] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA] placeholder:text-[#6B7771] dark:placeholder:text-[#6B7B74] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]';

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  description: string;
  Icon: typeof Sun;
}> = [
  {
    id: 'light',
    label: 'Light',
    description: 'Bright alpine stone surfaces for daylight browsing.',
    Icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Low-glare glacier slate palette for evening planning.',
    Icon: Moon,
  },
  {
    id: 'system',
    label: 'System',
    description: 'Automatically matches your device appearance preference.',
    Icon: Monitor,
  },
];

export function AccountView({
  initialTab,
  user,
  wishlistIds,
  themePref,
  onChangeTheme,
  onSignIn,
  onSignOut,
  onProfileUpdated,
  onOpenProduct,
  onAddToCart,
  onToggleWishlist,
  onNotify,
}: AccountViewProps) {
  const [tab, setTab] = useState<'orders' | 'profile' | 'wishlist' | 'settings'>(initialTab);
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

  const renderSettingsPanel = () => (
    <div className="max-w-2xl space-y-6">
      <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-[#141917] dark:text-[#E8ECEA]">Appearance</h2>
          <p className="mt-1 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
            Choose how Zanskar Gear looks on this device. Your preference is saved automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Theme preference">
          {THEME_OPTIONS.map(({ id, label, description, Icon }) => {
            const active = themePref === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  onChangeTheme(id);
                  onNotify(`Theme set to ${label}.`);
                }}
                className={`text-left p-4 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D3D31] dark:focus-visible:ring-[#5FA086] ${
                  active
                    ? 'border-[#1D3D31] dark:border-[#5FA086] bg-[#F6F7F6] dark:bg-[#1F2824]'
                    : 'border-[#D5DBD7] dark:border-[#2A3631] bg-white dark:bg-[#111714] hover:border-[#9AA7A0] dark:hover:border-[#4B6158]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon
                    className={`w-4 h-4 ${
                      active ? 'text-[#1D3D31] dark:text-[#84B8A3]' : 'text-[#4C5752] dark:text-[#9BA8A2]'
                    }`}
                  />
                  {active ? (
                    <span className="text-[11px] font-medium text-[#1D3D31] dark:text-[#84B8A3]">
                      Active
                    </span>
                  ) : null}
                </div>
                <p className="mt-3 text-sm font-semibold text-[#141917] dark:text-[#E8ECEA]">{label}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#4C5752] dark:text-[#9BA8A2]">
                  {description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {!user ? (
        <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA]">Account Sign-In</h3>
            <p className="mt-0.5 text-xs text-[#4C5752] dark:text-[#9BA8A2]">
              Sign in to sync orders, saved addresses, and your trek wishlist.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-xs font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] whitespace-nowrap shrink-0"
          >
            Sign in with Google
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 md:py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D5DBD7] dark:border-[#2A3631] pb-6">
        <div>
          <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">
            {user
              ? `${user.role === 'admin' ? 'Administrator Account' : 'Member Account'} · ${user.email}`
              : 'Guest Preferences'}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA]">
            {user ? user.fullName || 'Your Account' : 'Account & Settings'}
          </h1>
        </div>
        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            className="px-4 py-2 text-xs font-medium border border-[#D5DBD7] dark:border-[#2A3631] bg-white dark:bg-[#161D1A] text-[#141917] dark:text-[#E8ECEA] rounded hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824] self-start sm:self-auto"
          >
            Sign Out
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 text-xs font-medium bg-[#1D3D31] dark:bg-[#2C5E4B] text-white rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] self-start sm:self-auto"
          >
            Sign in with Google
          </button>
        )}
      </div>

      {/* Segmented interactive tabs */}
      <div className="mt-6 flex overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 bg-[#ECEFEE] dark:bg-[#161D1A] border border-transparent dark:border-[#2A3631] rounded-md">
          {(['orders', 'profile', 'wishlist', 'settings'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                tab === t
                  ? 'bg-white dark:bg-[#24302B] text-[#141917] dark:text-[#E8ECEA] shadow-sm'
                  : 'text-[#4C5752] dark:text-[#9BA8A2] hover:text-[#141917] dark:hover:text-[#E8ECEA]'
              }`}
            >
              {t === 'orders'
                ? `Orders (${orders.length})`
                : t === 'wishlist'
                  ? `Wishlist (${wishlistProducts.length})`
                  : t === 'settings'
                    ? 'Settings'
                    : 'Profile & Addresses'}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8">
        {tab === 'settings' ? (
          renderSettingsPanel()
        ) : !user ? (
          <div className="max-w-xl py-16 px-6 mx-auto text-center bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md">
            <h2 className="text-2xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA]">
              Sign in to Zanskar Gear
            </h2>
            <p className="mt-2 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
              View your orders, track deliveries across India, manage saved addresses, and sync your wishlist.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onSignIn}
                className="px-6 py-2.5 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B]"
              >
                Sign in with Google
              </button>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="px-5 py-2.5 border border-[#D5DBD7] dark:border-[#2A3631] text-sm font-medium text-[#141917] dark:text-[#E8ECEA] rounded hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824]"
              >
                Open Theme Settings
              </button>
            </div>
          </div>
        ) : (
          <>
            {loading && orders.length === 0 && addresses.length === 0 ? (
              <div className="py-12 text-sm text-[#4C5752] dark:text-[#9BA8A2]">Loading your account details...</div>
            ) : null}

            {tab === 'orders' ? (
              orders.length === 0 ? (
                <div className="py-16 text-center bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md">
                  <p className="text-base font-medium text-[#141917] dark:text-[#E8ECEA]">No orders yet</p>
                  <p className="mt-1 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
                    Orders you place with Razorpay or Cash on Delivery will appear here with live tracking.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {orders.map((order) => {
                    const activeIdx = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
                    const isCancelled = order.status === 'CANCELLED';
                    return (
                      <article
                        key={order.id}
                        className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md overflow-hidden"
                      >
                        <div className="px-6 py-4 bg-[#F6F7F6] dark:bg-[#111714] border-b border-[#D5DBD7] dark:border-[#2A3631] flex flex-wrap items-center justify-between gap-4 text-xs">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[#4C5752] dark:text-[#9BA8A2]">
                            <span>
                              Order <strong className="font-mono text-[#141917] dark:text-[#E8ECEA]">{order.orderNumber}</strong>
                            </span>
                            <span>Placed {formatDate(order.createdAt)}</span>
                            <span>
                              Payment:{' '}
                              <strong className={order.paymentStatus === 'PAID' ? 'text-[#1D3D31] dark:text-[#84B8A3]' : 'text-[#141917] dark:text-[#E8ECEA]'}>
                                {order.paymentMethod} · {order.paymentStatus}
                              </strong>
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">
                            {formatInr(order.totalInr)}
                          </span>
                        </div>

                        <div className="p-6 space-y-6">
                          {isCancelled ? (
                            <p className="text-sm font-medium text-[#8B2E24] dark:text-[#E58D82]">Order Cancelled</p>
                          ) : (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-[#141917] dark:text-[#E8ECEA]">
                                  Status: {ORDER_STATUS_LABEL[order.status] ?? order.status}
                                </span>
                                {order.trackingNumber ? (
                                  <span className="font-mono text-[#4C5752] dark:text-[#9BA8A2]">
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
                                          done ? 'bg-[#1D3D31] dark:bg-[#5FA086]' : 'bg-[#D5DBD7] dark:bg-[#2A3631]'
                                        }`}
                                      />
                                      <p
                                        className={`text-[11px] truncate ${
                                          done
                                            ? 'text-[#141917] dark:text-[#E8ECEA] font-medium'
                                            : 'text-[#6B7771] dark:text-[#7B8A84]'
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

                          <div className="divide-y divide-[#ECEFEE] dark:divide-[#24302B]">
                            {order.items.map((item) => (
                              <div key={item.id} className="py-2.5 flex items-center justify-between text-sm">
                                <div>
                                  <span className="font-medium text-[#141917] dark:text-[#E8ECEA]">{item.productName}</span>
                                  <span className="ml-2 text-xs text-[#4C5752] dark:text-[#9BA8A2] tabular-nums">
                                    × {item.quantity}
                                  </span>
                                </div>
                                <span className="tabular-nums text-[#141917] dark:text-[#E8ECEA]">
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
                    className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6 space-y-4"
                  >
                    <h2 className="text-base font-semibold text-[#141917] dark:text-[#E8ECEA]">Contact Details</h2>
                    <div>
                      <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Full Name</label>
                      <input required type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className={INPUT_CLS} />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Email</label>
                      <input
                        disabled
                        type="email"
                        value={user.email}
                        className="w-full px-3 py-2 text-sm border border-[#ECEFEE] dark:border-[#24302B] bg-[#F6F7F6] dark:bg-[#111714] text-[#4C5752] dark:text-[#7B8A84] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Phone</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className={INPUT_CLS}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="px-5 py-2.5 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B]"
                    >
                      {savingProfile ? 'Saving...' : 'Save Changes'}
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-7 space-y-6">
                  <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6 space-y-4">
                    <h2 className="text-base font-semibold text-[#141917] dark:text-[#E8ECEA]">Saved Addresses</h2>
                    {addresses.length === 0 ? (
                      <p className="text-sm text-[#4C5752] dark:text-[#9BA8A2]">No saved shipping addresses yet.</p>
                    ) : (
                      <div className="divide-y divide-[#ECEFEE] dark:divide-[#24302B]">
                        {addresses.map((addr) => (
                          <div key={addr.id} className="py-3 flex items-start justify-between gap-4">
                            <div className="text-sm">
                              <p className="font-semibold text-[#141917] dark:text-[#E8ECEA]">
                                {addr.label} · {addr.recipientName}
                                {addr.isDefault ? (
                                  <span className="ml-2 text-xs font-normal text-[#1D3D31] dark:text-[#84B8A3]">Default</span>
                                ) : null}
                              </p>
                              <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2] mt-0.5">
                                {addr.line1}
                                {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} — {addr.pincode}
                              </p>
                              <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">{addr.phone}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAddress(addr.id)}
                              aria-label="Delete address"
                              className="p-1.5 text-[#6B7771] dark:text-[#7B8A84] hover:text-[#8B2E24] dark:hover:text-[#E58D82]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleAddAddress} className="pt-4 border-t border-[#ECEFEE] dark:border-[#24302B] grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <h3 className="sm:col-span-2 text-sm font-semibold text-[#141917] dark:text-[#E8ECEA]">Add Address</h3>
                      <input required type="text" value={newAddr.label} onChange={(e) => setNewAddr((p) => ({ ...p, label: e.target.value }))} placeholder="Label (Home / Office)" className={INPUT_CLS} />
                      <input required type="text" value={newAddr.recipientName} onChange={(e) => setNewAddr((p) => ({ ...p, recipientName: e.target.value }))} placeholder="Recipient name" className={INPUT_CLS} />
                      <input required type="tel" value={newAddr.phone} onChange={(e) => setNewAddr((p) => ({ ...p, phone: e.target.value }))} placeholder="Phone" className={INPUT_CLS} />
                      <input required pattern="\d{6}" maxLength={6} type="text" value={newAddr.pincode} onChange={(e) => setNewAddr((p) => ({ ...p, pincode: e.target.value }))} placeholder="6-digit PIN code" className={`${INPUT_CLS} font-mono`} />
                      <input required type="text" value={newAddr.line1} onChange={(e) => setNewAddr((p) => ({ ...p, line1: e.target.value }))} placeholder="Street address" className={`sm:col-span-2 ${INPUT_CLS}`} />
                      <input required type="text" value={newAddr.city} onChange={(e) => setNewAddr((p) => ({ ...p, city: e.target.value }))} placeholder="City" className={INPUT_CLS} />
                      <input required type="text" value={newAddr.state} onChange={(e) => setNewAddr((p) => ({ ...p, state: e.target.value }))} placeholder="State" className={INPUT_CLS} />
                      <button
                        type="submit"
                        className="sm:col-span-2 py-2.5 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B]"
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
                <div className="py-16 text-center bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md">
                  <p className="text-base font-medium text-[#141917] dark:text-[#E8ECEA]">No saved gear yet</p>
                  <p className="mt-1 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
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
          </>
        )}
      </div>
    </div>
  );
}
