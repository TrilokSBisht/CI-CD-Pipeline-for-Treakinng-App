import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Heart, Minus, Plus, Star } from 'lucide-react';
import type { ProductDTO, ReviewDTO, UserProfileDTO } from '../types/shop.ts';
import { discountPercent, formatDate, formatInr } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';
import { ProductVisual } from './ProductVisual.tsx';

interface ProductDetailViewProps {
  slug: string;
  user: UserProfileDTO | null;
  isWishlisted: boolean;
  onBack: () => void;
  onAddToCart: (product: ProductDTO, quantity: number) => void;
  onToggleWishlist: (productId: number) => void;
  onRequireSignIn: () => void;
  onNotify: (msg: string) => void;
}

export function ProductDetailView({
  slug,
  user,
  isWishlisted,
  onBack,
  onAddToCart,
  onToggleWishlist,
  onRequireSignIn,
  onNotify,
}: ProductDetailViewProps) {
  const [product, setProduct] = useState<ProductDTO | null>(null);
  const [reviews, setReviews] = useState<ReviewDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);

  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [trekRoute, setTrekRoute] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  async function loadDetail() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(slug)}`);
      const data = (await res.json()) as { product?: ProductDTO; reviews?: ReviewDTO[]; error?: string };
      if (!res.ok || !data.product) {
        setError(data.error ?? 'Product could not be loaded.');
        setProduct(null);
      } else {
        setProduct(data.product);
        setReviews(data.reviews ?? []);
        setActiveImage(0);
      }
    } catch {
      setError('Unable to reach the store right now.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDetail();
  }, [slug]);

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    if (!user) {
      onRequireSignIn();
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await authFetch(`/api/products/${product.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, title, comment, trekRoute }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotify(data.error ?? 'Could not submit review.');
      } else {
        setTitle('');
        setComment('');
        setTrekRoute('');
        setRating(5);
        onNotify('Thank you — your review is live.');
        await loadDetail();
      }
    } catch {
      onNotify('Please sign in to post a review.');
    } finally {
      setSubmittingReview(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="h-5 w-28 bg-[#ECEFEE] dark:bg-[#1F2824] rounded animate-pulse mb-8" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 aspect-[4/3] bg-[#ECEFEE] dark:bg-[#1F2824] rounded-md animate-pulse" />
          <div className="lg:col-span-5 space-y-4">
            <div className="h-4 w-32 bg-[#ECEFEE] dark:bg-[#1F2824] rounded animate-pulse" />
            <div className="h-9 w-3/4 bg-[#ECEFEE] dark:bg-[#1F2824] rounded animate-pulse" />
            <div className="h-6 w-24 bg-[#ECEFEE] dark:bg-[#1F2824] rounded animate-pulse" />
            <div className="h-28 w-full bg-[#ECEFEE] dark:bg-[#1F2824] rounded animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-16 text-center">
        <p className="text-lg font-medium text-[#141917] dark:text-[#E8ECEA]">{error ?? 'Product not found'}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-5 py-2.5 text-sm font-medium bg-[#1D3D31] dark:bg-[#2C5E4B] text-white rounded hover:bg-[#152E24] dark:hover:bg-[#36725B]"
        >
          Back to Catalogue
        </button>
      </div>
    );
  }

  const pctOff = discountPercent(product.priceInr, product.compareAtPriceInr);
  const specEntries = Object.entries(product.specs ?? {});
  const outOfStock = product.stockQty <= 0;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 md:py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-[#4C5752] dark:text-[#9BA8A2] hover:text-[#141917] dark:hover:text-[#E8ECEA] transition-colors mb-8"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Catalogue</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-7 space-y-3 lg:sticky lg:top-24">
          <div className="aspect-[4/3] w-full bg-[#ECEFEE] dark:bg-[#1F2824] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md overflow-hidden">
            <ProductVisual
              src={product.images[activeImage] ?? product.images[0]}
              alt={product.name}
              visualKey={product.visualKey}
            />
          </div>
          {product.images.length > 1 ? (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {product.images.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImage(idx)}
                  className={`w-20 aspect-[4/3] rounded border overflow-hidden shrink-0 ${
                    idx === activeImage
                      ? 'border-[#1D3D31] dark:border-[#5FA086] ring-2 ring-[#1D3D31]/30'
                      : 'border-[#D5DBD7] dark:border-[#2A3631]'
                  }`}
                >
                  <ProductVisual src={img} alt={`${product.name} view ${idx + 1}`} visualKey={product.visualKey} />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-2 border-b border-[#D5DBD7] dark:border-[#2A3631] pb-6">
            <div className="flex items-center gap-2 text-xs text-[#4C5752] dark:text-[#9BA8A2]">
              <span>{product.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{product.sku}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#141917] dark:text-[#E8ECEA] leading-tight">
              {product.name}
            </h1>
            <div className="flex items-center gap-2 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
              <span className="inline-flex items-center gap-1 text-[#141917] dark:text-[#E8ECEA] font-medium tabular-nums">
                <Star className="w-4 h-4 text-[#B45A1C] dark:text-[#E08B4C]" fill="currentColor" />
                {product.ratingAvg > 0 ? product.ratingAvg.toFixed(1) : 'New'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{product.reviewCount} reviews</span>
            </div>

            <div className="pt-3 flex items-baseline gap-3 tabular-nums">
              <span className="text-2xl font-semibold text-[#141917] dark:text-[#E8ECEA]">
                {formatInr(product.priceInr)}
              </span>
              {product.compareAtPriceInr && product.compareAtPriceInr > product.priceInr ? (
                <>
                  <span className="text-base text-[#6B7771] dark:text-[#7B8A84] line-through">
                    {formatInr(product.compareAtPriceInr)}
                  </span>
                  <span className="text-sm font-medium text-[#B45A1C] dark:text-[#E08B4C]">{pctOff}% off</span>
                </>
              ) : null}
            </div>
            <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">Inclusive of GST · Free shipping above ₹4,999</p>
          </div>

          <p className="text-[15px] leading-relaxed text-[#2C3531] dark:text-[#CBD5D0]">{product.description}</p>

          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between text-xs text-[#4C5752] dark:text-[#9BA8A2]">
              <span>
                {outOfStock
                  ? 'Currently out of stock'
                  : product.stockQty <= product.lowStockThreshold
                    ? `Low stock — ${product.stockQty} units remaining`
                    : `In stock (${product.stockQty} units ready to ship)`}
              </span>
              <span>Dispatch from {product.warehouseCode}</span>
            </div>

            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-[#D5DBD7] dark:border-[#2A3631] rounded bg-white dark:bg-[#161D1A]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-10 h-11 flex items-center justify-center text-[#141917] dark:text-[#E8ECEA] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824]"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center text-sm font-medium tabular-nums text-[#141917] dark:text-[#E8ECEA]">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={quantity >= product.stockQty}
                  onClick={() => setQuantity((q) => Math.min(product.stockQty, q + 1))}
                  aria-label="Increase quantity"
                  className="w-10 h-11 flex items-center justify-center text-[#141917] dark:text-[#E8ECEA] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824] disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => onAddToCart(product, quantity)}
                className="flex-1 h-11 px-6 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] disabled:bg-[#C6CDC9] dark:disabled:bg-[#2A3631] disabled:text-[#4C5752] dark:disabled:text-[#7B8A84] transition-colors"
              >
                {outOfStock ? 'Out of Stock' : 'Add to Pack'}
              </button>

              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                className={`h-11 w-11 rounded border flex items-center justify-center transition-colors ${
                  isWishlisted
                    ? 'bg-[#1D3D31] dark:bg-[#2C5E4B] border-[#1D3D31] dark:border-[#2C5E4B] text-white'
                    : 'bg-white dark:bg-[#161D1A] border-[#D5DBD7] dark:border-[#2A3631] text-[#141917] dark:text-[#E8ECEA] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824]'
                }`}
              >
                <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          {specEntries.length > 0 ? (
            <div className="pt-6 border-t border-[#D5DBD7] dark:border-[#2A3631]">
              <h2 className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA] mb-3">Technical Specifications</h2>
              <dl className="divide-y divide-[#ECEFEE] dark:divide-[#24302B] text-sm">
                {specEntries.map(([label, value]) => (
                  <div key={label} className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#4C5752] dark:text-[#9BA8A2]">{label}</dt>
                    <dd className="text-[#141917] dark:text-[#E8ECEA] font-medium text-right">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </div>
      </div>

      <section className="mt-16 pt-12 border-t border-[#D5DBD7] dark:border-[#2A3631] grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-6">
          <h2 className="text-xl font-semibold text-[#141917] dark:text-[#E8ECEA]">
            Field Reviews ({reviews.length})
          </h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-[#4C5752] dark:text-[#9BA8A2]">
              No reviews yet for this gear. Share your experience after your next trek.
            </p>
          ) : (
            <div className="divide-y divide-[#D5DBD7] dark:divide-[#2A3631]">
              {reviews.map((rev) => (
                <article key={rev.id} className="py-5 first:pt-0 space-y-2">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-xs text-[#4C5752] dark:text-[#9BA8A2]">
                      <span className="font-semibold text-[#141917] dark:text-[#E8ECEA] text-sm">{rev.reviewerName}</span>
                      {rev.verifiedPurchase ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#1D3D31] dark:text-[#84B8A3]">
                            <Check className="w-3 h-3" /> Verified Buyer
                          </span>
                        </>
                      ) : null}
                      {rev.trekRoute ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rev.trekRoute}</span>
                        </>
                      ) : null}
                    </div>
                    <span className="text-xs text-[#6B7771] dark:text-[#7B8A84] shrink-0">{formatDate(rev.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className="w-3.5 h-3.5 text-[#B45A1C] dark:text-[#E08B4C]"
                        fill={n <= rev.rating ? 'currentColor' : 'none'}
                      />
                    ))}
                  </div>
                  <h3 className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA]">{rev.title}</h3>
                  <p className="text-sm text-[#2C3531] dark:text-[#CBD5D0] leading-relaxed">{rev.comment}</p>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded-md p-6">
            <h3 className="text-base font-semibold text-[#141917] dark:text-[#E8ECEA]">Write a Field Review</h3>
            <p className="mt-1 text-xs text-[#4C5752] dark:text-[#9BA8A2]">
              Tell fellow trekkers how this performed on trail.
            </p>
            <form onSubmit={handleSubmitReview} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1.5">Rating</label>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      aria-label={`Rate ${n} stars`}
                      className="p-1 rounded hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824]"
                    >
                      <Star
                        className="w-5 h-5 text-[#B45A1C] dark:text-[#E08B4C]"
                        fill={n <= rating ? 'currentColor' : 'none'}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Title</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Summary of trail performance"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#111714] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA] placeholder:text-[#6B7771] dark:placeholder:text-[#6B7B74] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Trek Route (optional)</label>
                <input
                  type="text"
                  value={trekRoute}
                  onChange={(e) => setTrekRoute(e.target.value)}
                  placeholder="e.g., Hampta Pass, 4,270m"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#111714] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA] placeholder:text-[#6B7771] dark:placeholder:text-[#6B7B74] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#141917] dark:text-[#E8ECEA] mb-1">Review</label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Fit, waterproofing, durability, weather conditions..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#111714] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA] placeholder:text-[#6B7771] dark:placeholder:text-[#6B7B74] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]"
                />
              </div>
              <button
                type="submit"
                disabled={submittingReview}
                className="w-full py-2.5 px-4 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] transition-colors"
              >
                {user ? (submittingReview ? 'Submitting...' : 'Post Review') : 'Sign in to Post Review'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
