import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ArrowRight, Menu, Search, ShoppingBag, Star, X } from 'lucide-react';
import type {
  CartItemDTO,
  CategoryDTO,
  OrderDTO,
  ProductDTO,
  ReviewDTO,
  UserProfileDTO,
} from './types/shop.ts';
import { auth, authFetch, getAuthErrorMessage, logOut, signInWithGoogle } from './lib/firebase.ts';
import { formatDate, formatInr } from './lib/format.ts';
import {
  applyTheme,
  readThemePreference,
  saveAndApplyTheme,
  type ThemePreference,
} from './lib/theme.ts';
import { ProductVisual } from './components/ProductVisual.tsx';
import { ProductCard } from './components/ProductCard.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { ProductDetailView } from './components/ProductDetailView.tsx';
import { CheckoutModal } from './components/CheckoutModal.tsx';
import { AccountView } from './components/AccountView.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

type ViewState =
  | { page: 'home' }
  | { page: 'shop'; category?: string }
  | { page: 'product'; slug: string }
  | { page: 'account'; tab: 'orders' | 'profile' | 'wishlist' | 'settings' }
  | { page: 'admin' };

const HERO_IMAGE_URL = '/images/hero-zanskar.jpg';
const GUEST_CART_KEY = 'zanskar_guest_cart_v1';

function readGuestCart(): Array<{ productId: number; quantity: number }> {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGuestCart(items: Array<{ productId: number; quantity: number }>) {
  try {
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const [view, setView] = useState<ViewState>({ page: 'home' });
  const [promoVisible, setPromoVisible] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>(() => readThemePreference());

  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [allProducts, setAllProducts] = useState<ProductDTO[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<ProductDTO[]>([]);
  const [featuredReviews, setFeaturedReviews] = useState<ReviewDTO[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [maxPriceFilter, setMaxPriceFilter] = useState(25000);
  const [sortBy, setSortBy] = useState('featured');

  const [user, setUser] = useState<UserProfileDTO | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cartItems, setCartItems] = useState<CartItemDTO[]>([]);
  const [wishlistIds, setWishlistIds] = useState<Set<number>>(new Set());
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountInr: number;
    label: string;
  } | null>(null);

  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Sync theme preference & listen to OS preference when in 'system' mode
  useEffect(() => {
    applyTheme(themePref);
    if (themePref !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => applyTheme('system');
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, [themePref]);

  const handleChangeTheme = useCallback((pref: ThemePreference) => {
    setThemePref(pref);
    saveAndApplyTheme(pref);
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 4800);
  }, []);

  const loadBaseCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [catRes, prodRes, revRes] = await Promise.all([
        fetch('/api/categories'),
        fetch('/api/products?sort=featured'),
        fetch('/api/reviews/featured'),
      ]);
      if (!catRes.ok || !prodRes.ok) {
        const failedRes = !catRes.ok ? catRes : prodRes;
        let msg = `Unable to load catalogue right now (HTTP ${failedRes.status}). Please refresh.`;
        try {
          const body = (await failedRes.json()) as { error?: string };
          if (body.error) msg = body.error;
        } catch {
          // Keep HTTP status fallback message
        }
        setCatalogError(msg);
        return;
      }
      const catData = (await catRes.json()) as { categories: CategoryDTO[] };
      const prodData = (await prodRes.json()) as { products: ProductDTO[] };
      const revData = revRes.ok ? ((await revRes.json()) as { reviews: ReviewDTO[] }) : { reviews: [] };

      setCategories(catData.categories);
      setAllProducts(prodData.products);
      setFeaturedReviews(revData.reviews);
    } catch {
      setCatalogError('Connection issue while reaching the store.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadBaseCatalog();
  }, [loadBaseCatalog]);

  useEffect(() => {
    if (view.page !== 'shop') return;
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (selectedCategory && selectedCategory !== 'all') params.set('category', selectedCategory);
    if (maxPriceFilter < 25000) params.set('maxPrice', String(maxPriceFilter));
    params.set('sort', sortBy);

    let active = true;
    void (async () => {
      try {
        const res = await fetch(`/api/products?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { products: ProductDTO[] };
        if (active) setCatalogProducts(data.products);
      } catch {
        // Keep previous results on transient failure
      }
    })();
    return () => {
      active = false;
    };
  }, [view.page, searchQuery, selectedCategory, maxPriceFilter, sortBy, allProducts]);

  const syncGuestCartFromProducts = useCallback((prods: ProductDTO[]) => {
    const raw = readGuestCart();
    const mapped: CartItemDTO[] = [];
    for (const entry of raw) {
      const p = prods.find((x) => x.id === entry.productId);
      if (!p) continue;
      mapped.push({
        id: -p.id,
        productId: p.id,
        quantity: Math.min(entry.quantity, Math.max(1, p.stockQty)),
        product: {
          id: p.id,
          name: p.name,
          slug: p.slug,
          sku: p.sku,
          priceInr: p.priceInr,
          compareAtPriceInr: p.compareAtPriceInr,
          images: p.images,
          visualKey: p.visualKey,
          stockQty: p.stockQty,
          categoryName: p.categoryName,
        },
      });
    }
    setCartItems(mapped);
  }, []);

  useEffect(() => {
    if (!user && authReady && allProducts.length > 0) {
      syncGuestCartFromProducts(allProducts);
    }
  }, [user, authReady, allProducts, syncGuestCartFromProducts]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setWishlistIds(new Set());
        setAuthReady(true);
        return;
      }
      try {
        const meRes = await authFetch('/api/me');
        if (!meRes.ok) {
          let errMsg = `Account sync failed (HTTP ${meRes.status}).`;
          try {
            const errBody = (await meRes.json()) as { error?: string };
            if (errBody.error) errMsg = errBody.error;
          } catch {
            // Keep HTTP status fallback message
          }
          setUser(null);
          notify(errMsg);
          setAuthReady(true);
          return;
        }
        const meData = (await meRes.json()) as { user: UserProfileDTO };
        setUser(meData.user);

        const guest = readGuestCart();
        if (guest.length > 0) {
          const mergeRes = await authFetch('/api/cart/merge', {
            method: 'POST',
            body: JSON.stringify({ items: guest }),
          });
          if (mergeRes.ok) {
            writeGuestCart([]);
            const d = (await mergeRes.json()) as { items: CartItemDTO[] };
            setCartItems(d.items);
          }
        } else {
          const cartRes = await authFetch('/api/cart');
          if (cartRes.ok) {
            const d = (await cartRes.json()) as { items: CartItemDTO[] };
            setCartItems(d.items);
          }
        }

        const wishRes = await authFetch('/api/wishlist');
        if (wishRes.ok) {
          const d = (await wishRes.json()) as { items: ProductDTO[] };
          setWishlistIds(new Set(d.items.map((i) => i.id)));
        }
      } catch (err) {
        setUser(null);
        notify(err instanceof Error ? err.message : 'Unable to reach the server after sign-in.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [notify]);

  async function handleSignIn() {
    try {
      await signInWithGoogle();
      notify('Signed in to Zanskar Gear.');
    } catch (error) {
      notify(getAuthErrorMessage(error));
    }
  }

  async function handleSignOut() {
    await logOut();
    setUser(null);
    setAppliedCoupon(null);
    setWishlistIds(new Set());
    setView({ page: 'home' });
    notify('Signed out.');
  }

  function navigateShop(categorySlug = 'all') {
    setSelectedCategory(categorySlug);
    setView({ page: 'shop', category: categorySlug });
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigateProduct(slug: string) {
    setView({ page: 'product', slug });
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigateAccount(tab: 'orders' | 'profile' | 'wishlist' | 'settings') {
    setView({ page: 'account', tab });
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleAddToCart(product: ProductDTO, quantity = 1) {
    if (product.stockQty <= 0) {
      notify('This item is out of stock.');
      return;
    }
    if (user) {
      const res = await authFetch('/api/cart', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, quantity }),
      });
      const data = (await res.json()) as { items?: CartItemDTO[]; error?: string };
      if (!res.ok || !data.items) {
        notify(data.error ?? 'Could not add item to cart.');
        return;
      }
      setCartItems(data.items);
    } else {
      const raw = readGuestCart();
      const idx = raw.findIndex((x) => x.productId === product.id);
      if (idx >= 0) {
        raw[idx]!.quantity = Math.min(product.stockQty, raw[idx]!.quantity + quantity);
      } else {
        raw.push({ productId: product.id, quantity: Math.min(product.stockQty, quantity) });
      }
      writeGuestCart(raw);
      syncGuestCartFromProducts(allProducts);
    }
    setCartOpen(true);
    notify(`Added ${product.name} to your pack.`);
  }

  async function handleUpdateCartQty(productId: number, qty: number) {
    if (qty <= 0) {
      await handleRemoveCartItem(productId);
      return;
    }
    if (user) {
      const res = await authFetch(`/api/cart/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: qty }),
      });
      if (res.ok) {
        const d = (await res.json()) as { items: CartItemDTO[] };
        setCartItems(d.items);
      }
    } else {
      const raw = readGuestCart().map((x) =>
        x.productId === productId ? { ...x, quantity: qty } : x,
      );
      writeGuestCart(raw);
      syncGuestCartFromProducts(allProducts);
    }
  }

  async function handleRemoveCartItem(productId: number) {
    if (user) {
      const res = await authFetch(`/api/cart/${productId}`, { method: 'DELETE' });
      if (res.ok) {
        const d = (await res.json()) as { items: CartItemDTO[] };
        setCartItems(d.items);
      }
    } else {
      const raw = readGuestCart().filter((x) => x.productId !== productId);
      writeGuestCart(raw);
      syncGuestCartFromProducts(allProducts);
    }
  }

  async function handleToggleWishlist(productId: number) {
    if (!user) {
      notify('Sign in with Google to save gear to your wishlist.');
      void handleSignIn();
      return;
    }
    const already = wishlistIds.has(productId);
    const res = await authFetch(`/api/wishlist/${productId}`, {
      method: already ? 'DELETE' : 'POST',
    });
    if (res.ok) {
      setWishlistIds((prev) => {
        const next = new Set(prev);
        if (already) next.delete(productId);
        else next.add(productId);
        return next;
      });
      notify(already ? 'Removed from wishlist.' : 'Saved to wishlist.');
    }
  }

  async function handleApplyCoupon(code: string): Promise<string | null> {
    const subtotal = cartItems.reduce((sum, i) => sum + i.product.priceInr * i.quantity, 0);
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, subtotalInr: subtotal }),
    });
    const data = (await res.json()) as {
      valid?: boolean;
      code?: string;
      label?: string;
      discountInr?: number;
      error?: string;
    };
    if (!res.ok || !data.valid || !data.code) {
      return data.error ?? 'Invalid coupon code.';
    }
    setAppliedCoupon({
      code: data.code,
      discountInr: data.discountInr ?? 0,
      label: data.label ?? '',
    });
    return null;
  }

  function handleProceedToCheckout() {
    setCartOpen(false);
    if (!user) {
      notify('Please sign in with Google to complete checkout.');
      void handleSignIn();
      return;
    }
    setCheckoutOpen(true);
  }

  function handleOrderSuccess(order: OrderDTO) {
    setCartItems([]);
    setAppliedCoupon(null);
    void loadBaseCatalog();
    notify(`Order ${order.orderNumber} confirmed.`);
  }

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  );

  const featuredProducts = useMemo(
    () => allProducts.filter((p) => p.isFeatured || p.isBestSeller).slice(0, 6),
    [allProducts],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F6] dark:bg-[#0E1311] text-[#141917] dark:text-[#E8ECEA] transition-colors duration-150">
      {promoVisible && (
        <div className="bg-[#1D3D31] dark:bg-[#193329] text-white h-9 px-4 flex items-center justify-center relative text-xs">
          <p className="truncate pr-6">
            Free pan-India shipping above ₹4,999 <span aria-hidden="true" className="mx-2 opacity-60">·</span> Use code <span className="font-mono font-medium">TRAIL15</span> for 15% off
          </p>
          <button
            type="button"
            onClick={() => setPromoVisible(false)}
            aria-label="Dismiss promotion banner"
            className="absolute right-3 p-1 opacity-75 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#111714]/95 backdrop-blur border-b border-[#D5DBD7] dark:border-[#2A3631]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setView({ page: 'home' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-['Outfit'] text-xl font-bold tracking-tight text-[#141917] dark:text-[#E8ECEA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D3D31] dark:focus-visible:ring-[#5FA086] rounded"
          >
            Zanskar Gear
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4C5752] dark:text-[#9BA8A2]">
            <button
              type="button"
              onClick={() => navigateShop('all')}
              className={`hover:text-[#141917] dark:hover:text-[#E8ECEA] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'shop'
                  ? 'border-[#1D3D31] dark:border-[#5FA086] text-[#141917] dark:text-[#E8ECEA]'
                  : 'border-transparent'
              }`}
            >
              Shop
            </button>
            <button
              type="button"
              onClick={() => navigateAccount('orders')}
              className={`hover:text-[#141917] dark:hover:text-[#E8ECEA] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'account' && view.tab === 'orders'
                  ? 'border-[#1D3D31] dark:border-[#5FA086] text-[#141917] dark:text-[#E8ECEA]'
                  : 'border-transparent'
              }`}
            >
              Orders
            </button>
            <button
              type="button"
              onClick={() => navigateAccount('profile')}
              className={`hover:text-[#141917] dark:hover:text-[#E8ECEA] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'account' && (view.tab === 'profile' || view.tab === 'wishlist')
                  ? 'border-[#1D3D31] dark:border-[#5FA086] text-[#141917] dark:text-[#E8ECEA]'
                  : 'border-transparent'
              }`}
            >
              Account
            </button>
            <button
              type="button"
              onClick={() => navigateAccount('settings')}
              className={`hover:text-[#141917] dark:hover:text-[#E8ECEA] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'account' && view.tab === 'settings'
                  ? 'border-[#1D3D31] dark:border-[#5FA086] text-[#141917] dark:text-[#E8ECEA]'
                  : 'border-transparent'
              }`}
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'admin' });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-[#141917] dark:hover:text-[#E8ECEA] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'admin'
                  ? 'border-[#1D3D31] dark:border-[#5FA086] text-[#141917] dark:text-[#E8ECEA]'
                  : 'border-transparent'
              }`}
            >
              Admin
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#1D3D31] dark:bg-[#2C5E4B] text-white rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#1D3D31]"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">Cart ({cartCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 text-[#141917] dark:text-[#E8ECEA] rounded hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824]"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-[#D5DBD7] dark:border-[#2A3631] bg-white dark:bg-[#111714] px-6 py-4 flex flex-col gap-3 text-sm font-medium text-[#141917] dark:text-[#E8ECEA]">
            <button type="button" onClick={() => navigateShop('all')} className="text-left py-1">Shop</button>
            <button type="button" onClick={() => navigateAccount('orders')} className="text-left py-1">Orders</button>
            <button type="button" onClick={() => navigateAccount('profile')} className="text-left py-1">Account</button>
            <button type="button" onClick={() => navigateAccount('settings')} className="text-left py-1">Settings</button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'admin' });
                setMobileMenuOpen(false);
              }}
              className="text-left py-1"
            >
              Admin
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {view.page === 'home' && (
          <>
            <section className="relative w-full min-h-[540px] lg:min-h-[600px] flex items-end bg-[#141917] overflow-hidden">
              <img
                src={HERO_IMAGE_URL}
                alt="High-altitude Himalayan trekking trail in Zanskar Valley, Ladakh"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0E1311]/92 via-[#0E1311]/45 to-[#0E1311]/15" />

              <div className="relative z-10 max-w-7xl mx-auto w-full px-6 py-16 md:py-24">
                <div className="max-w-2xl space-y-5 text-white">
                  <p className="text-xs font-medium tracking-wide text-white/85">
                    Field-tested across Ladakh, Himachal &amp; Uttarakhand
                  </p>
                  <h1 className="text-[clamp(2.25rem,4.5vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-balance">
                    Built for high passes and monsoon ridges.
                  </h1>
                  <p className="text-base md:text-lg text-white/85 leading-relaxed max-w-xl">
                    Technical backpacks, waterproof boots, 4-season tents, and sub-zero sleep systems shipped directly across India.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => navigateShop('all')}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-white text-[#141917] text-sm font-semibold rounded hover:bg-[#ECEFEE] transition-colors"
                    >
                      <span>Shop Expedition Gear</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .getElementById('categories-section')
                          ?.scrollIntoView({ behavior: 'smooth' })
                      }
                      className="px-4 py-3 text-sm font-medium text-white underline underline-offset-4 hover:text-white/80"
                    >
                      Browse Categories
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section id="categories-section" className="max-w-7xl mx-auto px-6 py-16 md:py-20">
              <div className="flex items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA]">
                    Shop by Category
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
                    Eight core equipment lines designed for Indian trail conditions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateShop('all')}
                  className="text-sm font-medium text-[#1D3D31] dark:text-[#84B8A3] hover:underline whitespace-nowrap shrink-0"
                >
                  View all gear
                </button>
              </div>

              {catalogError ? (
                <div className="p-6 bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-sm text-[#8B2E24] dark:text-[#F09A90]">{catalogError}</p>
                  <button
                    type="button"
                    onClick={() => void loadBaseCatalog()}
                    className="px-4 py-2 text-xs font-medium bg-[#1D3D31] text-white rounded-md hover:bg-[#152E25] transition-colors shrink-0 self-start sm:self-auto"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => navigateShop(cat.slug)}
                      className="group text-left bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] hover:border-[#1D3D31] dark:hover:border-[#5FA086] rounded-md overflow-hidden transition-all duration-200 flex flex-col"
                    >
                      <div className="aspect-[4/3] w-full bg-[#ECEFEE] dark:bg-[#1F2824] overflow-hidden">
                        <ProductVisual
                          src={cat.imageUrl}
                          alt={cat.name}
                          visualKey={cat.iconKey}
                          className="transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="p-4 flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA] group-hover:text-[#1D3D31] dark:group-hover:text-[#84B8A3] truncate">
                          {cat.name}
                        </span>
                        <span className="text-xs text-[#6B7771] dark:text-[#7B8A84] tabular-nums shrink-0">
                          {cat.productCount ?? 0}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="max-w-7xl mx-auto px-6 py-12 md:py-16 border-t border-[#D5DBD7] dark:border-[#2A3631]">
              <div className="flex items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA]">
                    Featured &amp; Best Sellers
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
                    Our most trusted packs, boots, shelters, and weather shells in stock now.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateShop('all')}
                  className="text-sm font-medium text-[#1D3D31] dark:text-[#84B8A3] hover:underline whitespace-nowrap shrink-0"
                >
                  Open full catalogue
                </button>
              </div>

              {loadingCatalog ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="aspect-[4/4] bg-[#ECEFEE] dark:bg-[#1F2824] rounded-md animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {featuredProducts.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      isWishlisted={wishlistIds.has(p.id)}
                      onOpen={navigateProduct}
                      onAddToCart={(prod) => void handleAddToCart(prod, 1)}
                      onToggleWishlist={(id) => void handleToggleWishlist(id)}
                    />
                  ))}
                </div>
              )}
            </section>

            <section className="max-w-7xl mx-auto px-6 py-16 md:py-20 border-t border-[#D5DBD7] dark:border-[#2A3631]">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA]">
                    Tested by Indian Trekkers
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
                    Notes sent back from Pin Bhaba, Chadar, Hampta Pass, and Goechala.
                  </p>
                </div>
                <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">
                  Monsoon &amp; Winter Kit Offer · Code <span className="font-mono font-semibold text-[#1D3D31] dark:text-[#84B8A3]">TRAIL15</span> for 15% off orders above ₹3,000
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {featuredReviews.slice(0, 3).map((r) => (
                  <article
                    key={r.id}
                    className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className="w-3.5 h-3.5 text-[#B45A1C] dark:text-[#E08B4C]"
                            fill={n <= r.rating ? 'currentColor' : 'none'}
                          />
                        ))}
                      </div>
                      <h3 className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA]">{r.title}</h3>
                      <p className="text-sm text-[#4C5752] dark:text-[#9BA8A2] leading-relaxed">{r.comment}</p>
                    </div>
                    <div className="pt-4 border-t border-[#ECEFEE] dark:border-[#24302B] flex items-center justify-between gap-2 text-xs text-[#4C5752] dark:text-[#9BA8A2]">
                      <div>
                        <p className="font-semibold text-[#141917] dark:text-[#E8ECEA]">{r.reviewerName}</p>
                        <p>{r.trekRoute || 'Verified trekker'}</p>
                      </div>
                      <span className="shrink-0">{formatDate(r.createdAt)}</span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        {view.page === 'shop' && (
          <div className="max-w-7xl mx-auto px-6 py-10 md:py-12">
            <div className="border-b border-[#D5DBD7] dark:border-[#2A3631] pb-6 mb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA]">
                  {selectedCategory === 'all'
                    ? 'All Equipment'
                    : categories.find((c) => c.slug === selectedCategory)?.name ?? 'Catalogue'}
                </h1>
                <p className="mt-1 text-sm text-[#4C5752] dark:text-[#9BA8A2] tabular-nums">
                  {catalogProducts.length} products available · Prices in INR (incl. GST)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6B7771] dark:text-[#7B8A84] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search gear or SKU..."
                    className="pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded w-60 text-[#141917] dark:text-[#E8ECEA] placeholder:text-[#6B7771] dark:placeholder:text-[#6B7B74] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  aria-label="Sort products"
                  className="px-3 py-2 text-sm bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]"
                >
                  <option value="featured">Sort: Featured</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="rating">Highest Rated</option>
                  <option value="newest">Newest Arrivals</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <aside className="lg:col-span-3 space-y-6">
                <div>
                  <h2 className="text-xs font-semibold text-[#141917] dark:text-[#E8ECEA] mb-3">Categories</h2>
                  <div className="flex flex-wrap lg:flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className={`text-left px-3 py-2 text-xs rounded transition-colors ${
                        selectedCategory === 'all'
                          ? 'bg-[#1D3D31] dark:bg-[#2C5E4B] text-white font-medium'
                          : 'text-[#4C5752] dark:text-[#9BA8A2] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824] hover:text-[#141917] dark:hover:text-[#E8ECEA]'
                      }`}
                    >
                      All Categories
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.slug)}
                        className={`text-left px-3 py-2 text-xs rounded transition-colors flex items-center justify-between gap-2 ${
                          selectedCategory === cat.slug
                            ? 'bg-[#1D3D31] dark:bg-[#2C5E4B] text-white font-medium'
                            : 'text-[#4C5752] dark:text-[#9BA8A2] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824] hover:text-[#141917] dark:hover:text-[#E8ECEA]'
                        }`}
                      >
                        <span className="truncate">{cat.name}</span>
                        <span className="tabular-nums opacity-75">{cat.productCount ?? 0}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-5 border-t border-[#D5DBD7] dark:border-[#2A3631]">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-[#141917] dark:text-[#E8ECEA]">Max Price</span>
                    <span className="tabular-nums text-[#4C5752] dark:text-[#9BA8A2]">{formatInr(maxPriceFilter)}</span>
                  </div>
                  <input
                    type="range"
                    min={1000}
                    max={25000}
                    step={500}
                    value={maxPriceFilter}
                    onChange={(e) => setMaxPriceFilter(Number(e.target.value))}
                    className="w-full accent-[#1D3D31] dark:accent-[#5FA086]"
                  />
                  <div className="flex justify-between text-[11px] text-[#6B7771] dark:text-[#7B8A84] tabular-nums mt-1">
                    <span>₹1,000</span>
                    <span>₹25,000</span>
                  </div>
                </div>

                {(selectedCategory !== 'all' || searchQuery || maxPriceFilter < 25000) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('all');
                      setSearchQuery('');
                      setMaxPriceFilter(25000);
                      setSortBy('featured');
                    }}
                    className="text-xs font-medium text-[#1D3D31] dark:text-[#84B8A3] underline"
                  >
                    Clear all filters
                  </button>
                )}
              </aside>

              <div className="lg:col-span-9">
                {catalogProducts.length === 0 ? (
                  <div className="py-16 text-center bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md">
                    <p className="text-base font-medium text-[#141917] dark:text-[#E8ECEA]">No matching gear found</p>
                    <p className="mt-1 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
                      Try clearing your search term or raising the maximum price slider.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {catalogProducts.map((p) => (
                      <ProductCard
                        key={p.id}
                        product={p}
                        isWishlisted={wishlistIds.has(p.id)}
                        onOpen={navigateProduct}
                        onAddToCart={(prod) => void handleAddToCart(prod, 1)}
                        onToggleWishlist={(id) => void handleToggleWishlist(id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {view.page === 'product' && (
          <ProductDetailView
            slug={view.slug}
            user={user}
            isWishlisted={
              wishlistIds.has(allProducts.find((p) => p.slug === view.slug)?.id ?? -1)
            }
            onBack={() => navigateShop(selectedCategory)}
            onAddToCart={(prod, qty) => void handleAddToCart(prod, qty)}
            onToggleWishlist={(id) => void handleToggleWishlist(id)}
            onRequireSignIn={() => void handleSignIn()}
            onNotify={notify}
          />
        )}

        {view.page === 'account' && (
          <AccountView
            initialTab={view.tab}
            user={user}
            wishlistIds={wishlistIds}
            themePref={themePref}
            onChangeTheme={handleChangeTheme}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onProfileUpdated={setUser}
            onOpenProduct={navigateProduct}
            onAddToCart={(prod) => void handleAddToCart(prod, 1)}
            onToggleWishlist={(id) => void handleToggleWishlist(id)}
            onNotify={notify}
          />
        )}

        {view.page === 'admin' && (
          <AdminDashboard
            user={user}
            categories={categories}
            products={allProducts}
            onSignIn={() => void handleSignIn()}
            onCatalogMutated={loadBaseCatalog}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="bg-white dark:bg-[#111714] border-t border-[#D5DBD7] dark:border-[#2A3631] mt-16">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
          <div className="md:col-span-2 space-y-2">
            <p className="font-['Outfit'] text-lg font-bold text-[#141917] dark:text-[#E8ECEA]">Zanskar Gear</p>
            <p className="text-[#4C5752] dark:text-[#9BA8A2] max-w-sm leading-relaxed">
              Independent Himalayan trekking, camping, and mountaineering equipment outfitter shipping from Manali &amp; Bengaluru across India.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[#141917] dark:text-[#E8ECEA] text-xs">Explore</p>
            <div className="flex flex-col gap-1.5 text-[#4C5752] dark:text-[#9BA8A2]">
              <button type="button" onClick={() => navigateShop('trekking-backpacks')} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Backpacks</button>
              <button type="button" onClick={() => navigateShop('trekking-shoes')} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Trekking Shoes</button>
              <button type="button" onClick={() => navigateShop('camping-tents')} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Camping Tents</button>
              <button type="button" onClick={() => navigateShop('sleeping-bags')} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Sleeping Bags</button>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[#141917] dark:text-[#E8ECEA] text-xs">Account</p>
            <div className="flex flex-col gap-1.5 text-[#4C5752] dark:text-[#9BA8A2]">
              <button type="button" onClick={() => navigateAccount('orders')} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Track Order</button>
              <button type="button" onClick={() => navigateAccount('wishlist')} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Wishlist</button>
              <button type="button" onClick={() => navigateAccount('settings')} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Settings &amp; Theme</button>
              <button type="button" onClick={() => setView({ page: 'admin' })} className="text-left hover:text-[#141917] dark:hover:text-[#E8ECEA]">Admin Portal</button>
            </div>
          </div>
        </div>
        <div className="border-t border-[#ECEFEE] dark:border-[#24302B] px-6 py-4 text-center text-xs text-[#6B7771] dark:text-[#7B8A84]">
          © {new Date().getFullYear()} Zanskar Gear India · Prices listed in INR
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        appliedCoupon={appliedCoupon}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(id, qty) => void handleUpdateCartQty(id, qty)}
        onRemove={(id) => void handleRemoveCartItem(id)}
        onApplyCoupon={handleApplyCoupon}
        onClearCoupon={() => setAppliedCoupon(null)}
        onCheckout={handleProceedToCheckout}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={cartItems}
        appliedCoupon={appliedCoupon}
        onClose={() => setCheckoutOpen(false)}
        onOrderSuccess={handleOrderSuccess}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-[#141917] dark:bg-[#E8ECEA] text-white dark:text-[#141917] text-xs font-medium rounded-md shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
