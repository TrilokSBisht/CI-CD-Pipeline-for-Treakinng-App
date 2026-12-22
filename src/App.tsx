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
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { IMG_HERO } from './db/seed-data.ts';
import { formatDate, formatInr } from './lib/format.ts';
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
  | { page: 'account'; tab: 'orders' | 'profile' | 'wishlist' }
  | { page: 'admin' };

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

  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [allProducts, setAllProducts] = useState<ProductDTO[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<ProductDTO[]>([]);
  const [featuredReviews, setFeaturedReviews] = useState<ReviewDTO[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Shop filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [maxPriceFilter, setMaxPriceFilter] = useState(25000);
  const [sortBy, setSortBy] = useState('featured');

  // Auth & User State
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

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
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
        setCatalogError('Unable to load catalogue right now. Please refresh.');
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

  // Filtered catalog query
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

  // Build guest cart items from loaded products when signed out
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

  // Listen to Firebase Auth state and sync with PostgreSQL user + cart + wishlist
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
          setUser(null);
          setAuthReady(true);
          return;
        }
        const meData = (await meRes.json()) as { user: UserProfileDTO };
        setUser(meData.user);

        // Merge any guest cart items into PostgreSQL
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
      } catch {
        setUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  async function handleSignIn() {
    try {
      await signInWithGoogle();
      notify('Signed in to Zanskar Gear.');
    } catch {
      notify('Sign-in was cancelled or blocked.');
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
    <div className="min-h-screen flex flex-col bg-[#F6F7F6] text-[#141917]">
      {/* Slim Promo Ribbon (<= 36px) */}
      {promoVisible && (
        <div className="bg-[#1D3D31] text-white h-9 px-4 flex items-center justify-center relative text-xs">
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

      {/* Clean 3-Zone Header Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#D5DBD7]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => {
              setView({ page: 'home' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-['Outfit'] text-xl font-bold tracking-tight text-[#141917] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D3D31] rounded"
          >
            Zanskar Gear
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4C5752]">
            <button
              type="button"
              onClick={() => navigateShop('all')}
              className={`hover:text-[#141917] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'shop' ? 'border-[#1D3D31] text-[#141917]' : 'border-transparent'
              }`}
            >
              Shop
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'home' });
                window.setTimeout(() => {
                  document.getElementById('categories-section')?.scrollIntoView({ behavior: 'smooth' });
                }, 60);
              }}
              className="hover:text-[#141917] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'account', tab: 'orders' });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-[#141917] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'account' && view.tab === 'orders'
                  ? 'border-[#1D3D31] text-[#141917]'
                  : 'border-transparent'
              }`}
            >
              Orders
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'account', tab: 'profile' });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-[#141917] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'account' && view.tab !== 'orders'
                  ? 'border-[#1D3D31] text-[#141917]'
                  : 'border-transparent'
              }`}
            >
              Account
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'admin' });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-[#141917] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view.page === 'admin' ? 'border-[#1D3D31] text-[#141917]' : 'border-transparent'
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#1D3D31] text-white rounded hover:bg-[#152E24] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#1D3D31]"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">Cart ({cartCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 text-[#141917] rounded hover:bg-[#ECEFEE]"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-[#D5DBD7] bg-white px-6 py-4 flex flex-col gap-3 text-sm font-medium text-[#141917]">
            <button type="button" onClick={() => navigateShop('all')} className="text-left py-1">
              Shop
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'account', tab: 'orders' });
                setMobileMenuOpen(false);
              }}
              className="text-left py-1"
            >
              Orders
            </button>
            <button
              type="button"
              onClick={() => {
                setView({ page: 'account', tab: 'profile' });
                setMobileMenuOpen(false);
              }}
              className="text-left py-1"
            >
              Account
            </button>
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
            {/* Section 1: Mountain-Inspired Hero */}
            <section className="relative w-full min-h-[540px] lg:min-h-[600px] flex items-end bg-[#141917] overflow-hidden">
              <img
                src={IMG_HERO}
                alt="High-altitude Himalayan trekking trail in Zanskar Valley, Ladakh"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0E1311]/90 via-[#0E1311]/45 to-[#0E1311]/15" />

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

            {/* Section 2: Product Categories */}
            <section id="categories-section" className="max-w-7xl mx-auto px-6 py-16 md:py-20">
              <div className="flex items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#141917]">
                    Shop by Category
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4C5752]">
                    Eight core equipment lines designed for Indian trail conditions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateShop('all')}
                  className="text-sm font-medium text-[#1D3D31] hover:underline whitespace-nowrap shrink-0"
                >
                  View all gear
                </button>
              </div>

              {catalogError ? (
                <div className="p-6 bg-white border border-[#D5DBD7] rounded-md text-sm text-[#8B2E24]">
                  {catalogError}
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => navigateShop(cat.slug)}
                      className="group text-left bg-white border border-[#D5DBD7] hover:border-[#1D3D31] rounded-md overflow-hidden transition-all duration-200 flex flex-col"
                    >
                      <div className="aspect-[4/3] w-full bg-[#ECEFEE] overflow-hidden">
                        <ProductVisual
                          src={cat.imageUrl}
                          alt={cat.name}
                          visualKey={cat.iconKey}
                          className="transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="p-4 flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#141917] group-hover:text-[#1D3D31] truncate">
                          {cat.name}
                        </span>
                        <span className="text-xs text-[#6B7771] tabular-nums shrink-0">
                          {cat.productCount ?? 0}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Section 3: Featured & Best Sellers */}
            <section className="max-w-7xl mx-auto px-6 py-12 md:py-16 border-t border-[#D5DBD7]">
              <div className="flex items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#141917]">
                    Featured &amp; Best Sellers
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4C5752]">
                    Our most trusted packs, boots, shelters, and weather shells in stock now.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateShop('all')}
                  className="text-sm font-medium text-[#1D3D31] hover:underline whitespace-nowrap shrink-0"
                >
                  Open full catalogue
                </button>
              </div>

              {loadingCatalog ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="aspect-[4/4] bg-[#ECEFEE] rounded-md animate-pulse" />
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

            {/* Section 4: Trail Reviews & Season Offer */}
            <section className="max-w-7xl mx-auto px-6 py-16 md:py-20 border-t border-[#D5DBD7]">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#141917]">
                    Tested by Indian Trekkers
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4C5752]">
                    Notes sent back from Pin Bhaba, Chadar, Hampta Pass, and Goechala.
                  </p>
                </div>
                <p className="text-xs text-[#4C5752]">
                  Monsoon &amp; Winter Kit Offer · Code <span className="font-mono font-semibold text-[#1D3D31]">TRAIL15</span> for 15% off orders above ₹3,000
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {featuredReviews.slice(0, 3).map((r) => (
                  <article
                    key={r.id}
                    className="bg-white border border-[#D5DBD7] rounded-md p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className="w-3.5 h-3.5 text-[#B45A1C]"
                            fill={n <= r.rating ? '#B45A1C' : 'none'}
                          />
                        ))}
                      </div>
                      <h3 className="text-sm font-semibold text-[#141917]">{r.title}</h3>
                      <p className="text-sm text-[#4C5752] leading-relaxed">{r.comment}</p>
                    </div>
                    <div className="pt-4 border-t border-[#ECEFEE] flex items-center justify-between gap-2 text-xs text-[#4C5752]">
                      <div>
                        <p className="font-semibold text-[#141917]">{r.reviewerName}</p>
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
            <div className="border-b border-[#D5DBD7] pb-6 mb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-[#141917]">
                  {selectedCategory === 'all'
                    ? 'All Equipment'
                    : categories.find((c) => c.slug === selectedCategory)?.name ?? 'Catalogue'}
                </h1>
                <p className="mt-1 text-sm text-[#4C5752] tabular-nums">
                  {catalogProducts.length} products available · Prices in INR (incl. GST)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6B7771] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search gear or SKU..."
                    className="pl-9 pr-3 py-2 text-sm bg-white border border-[#D5DBD7] rounded w-60 focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  aria-label="Sort products"
                  className="px-3 py-2 text-sm bg-white border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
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
              {/* Filter Sidebar */}
              <aside className="lg:col-span-3 space-y-6">
                <div>
                  <h2 className="text-xs font-semibold text-[#141917] mb-3">Categories</h2>
                  <div className="flex flex-wrap lg:flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className={`text-left px-3 py-2 text-xs rounded transition-colors ${
                        selectedCategory === 'all'
                          ? 'bg-[#1D3D31] text-white font-medium'
                          : 'text-[#4C5752] hover:bg-[#ECEFEE] hover:text-[#141917]'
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
                            ? 'bg-[#1D3D31] text-white font-medium'
                            : 'text-[#4C5752] hover:bg-[#ECEFEE] hover:text-[#141917]'
                        }`}
                      >
                        <span className="truncate">{cat.name}</span>
                        <span className="tabular-nums opacity-75">{cat.productCount ?? 0}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-5 border-t border-[#D5DBD7]">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-[#141917]">Max Price</span>
                    <span className="tabular-nums text-[#4C5752]">{formatInr(maxPriceFilter)}</span>
                  </div>
                  <input
                    type="range"
                    min={1000}
                    max={25000}
                    step={500}
                    value={maxPriceFilter}
                    onChange={(e) => setMaxPriceFilter(Number(e.target.value))}
                    className="w-full accent-[#1D3D31]"
                  />
                  <div className="flex justify-between text-[11px] text-[#6B7771] tabular-nums mt-1">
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
                    className="text-xs font-medium text-[#1D3D31] underline"
                  >
                    Clear all filters
                  </button>
                )}
              </aside>

              {/* Results Grid */}
              <div className="lg:col-span-9">
                {catalogProducts.length === 0 ? (
                  <div className="py-16 text-center bg-white border border-[#D5DBD7] rounded-md">
                    <p className="text-base font-medium text-[#141917]">No matching gear found</p>
                    <p className="mt-1 text-sm text-[#4C5752]">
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

      {/* Clean Footer */}
      <footer className="bg-white border-t border-[#D5DBD7] mt-16">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
          <div className="md:col-span-2 space-y-2">
            <p className="font-['Outfit'] text-lg font-bold text-[#141917]">Zanskar Gear</p>
            <p className="text-[#4C5752] max-w-sm leading-relaxed">
              Independent Himalayan trekking, camping, and mountaineering equipment outfitter shipping from Manali &amp; Bengaluru across India.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[#141917] text-xs">Explore</p>
            <div className="flex flex-col gap-1.5 text-[#4C5752]">
              <button type="button" onClick={() => navigateShop('trekking-backpacks')} className="text-left hover:text-[#141917]">
                Backpacks
              </button>
              <button type="button" onClick={() => navigateShop('trekking-shoes')} className="text-left hover:text-[#141917]">
                Trekking Shoes
              </button>
              <button type="button" onClick={() => navigateShop('camping-tents')} className="text-left hover:text-[#141917]">
                Camping Tents
              </button>
              <button type="button" onClick={() => navigateShop('sleeping-bags')} className="text-left hover:text-[#141917]">
                Sleeping Bags
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[#141917] text-xs">Account</p>
            <div className="flex flex-col gap-1.5 text-[#4C5752]">
              <button type="button" onClick={() => setView({ page: 'account', tab: 'orders' })} className="text-left hover:text-[#141917]">
                Track Order
              </button>
              <button type="button" onClick={() => setView({ page: 'account', tab: 'wishlist' })} className="text-left hover:text-[#141917]">
                Wishlist
              </button>
              <button type="button" onClick={() => setView({ page: 'admin' })} className="text-left hover:text-[#141917]">
                Admin Portal
              </button>
            </div>
          </div>
        </div>
        <div className="border-t border-[#ECEFEE] px-6 py-4 text-center text-xs text-[#6B7771]">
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
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-[#141917] text-white text-xs font-medium rounded-md shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
