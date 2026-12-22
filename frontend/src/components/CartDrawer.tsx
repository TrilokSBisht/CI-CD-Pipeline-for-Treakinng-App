import { useState } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import type { CartItemDTO } from '../types/shop.ts';
import { formatInr } from '../lib/format.ts';
import { ProductVisual } from './ProductVisual.tsx';

interface CartDrawerProps {
  open: boolean;
  items: CartItemDTO[];
  appliedCoupon: { code: string; discountInr: number; label: string } | null;
  onClose: () => void;
  onUpdateQty: (productId: number, qty: number) => void;
  onRemove: (productId: number) => void;
  onApplyCoupon: (code: string) => Promise<string | null>;
  onClearCoupon: () => void;
  onCheckout: () => void;
}

const FREE_SHIPPING_THRESHOLD = 4999;

export function CartDrawer({
  open,
  items,
  appliedCoupon,
  onClose,
  onUpdateQty,
  onRemove,
  onApplyCoupon,
  onClearCoupon,
  onCheckout,
}: CartDrawerProps) {
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState<string | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.priceInr * item.quantity, 0);
  const discount = appliedCoupon ? appliedCoupon.discountInr : 0;
  const taxable = Math.max(0, subtotal - discount);
  const shipping = taxable === 0 || taxable >= FREE_SHIPPING_THRESHOLD ? 0 : 199;
  const total = taxable + shipping;
  const remainingForFreeShip = Math.max(0, FREE_SHIPPING_THRESHOLD - taxable);
  const shipProgress = Math.min(100, (taxable / FREE_SHIPPING_THRESHOLD) * 100);

  async function handleApply(e: React.FormEvent) {
    e.preventDefault();
    if (!couponInput.trim()) return;
    setApplyingCoupon(true);
    setCouponError(null);
    const err = await onApplyCoupon(couponInput.trim());
    setApplyingCoupon(false);
    if (err) {
      setCouponError(err);
    } else {
      setCouponInput('');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping cart">
      <div className="fixed inset-0 bg-[#141917]/50 dark:bg-black/65 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md bg-white dark:bg-[#161D1A] h-full flex flex-col shadow-2xl border-l border-[#D5DBD7] dark:border-[#2A3631]">
        <div className="px-6 py-4 border-b border-[#D5DBD7] dark:border-[#2A3631] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#141917] dark:text-[#E8ECEA]">Your Pack</h2>
            <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2] tabular-nums">
              {items.reduce((sum, i) => sum + i.quantity, 0)} items selected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="h-9 w-9 flex items-center justify-center rounded-md text-[#4C5752] dark:text-[#9BA8A2] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824] hover:text-[#141917] dark:hover:text-[#E8ECEA] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {items.length > 0 ? (
          <div className="px-6 py-3 bg-[#F6F7F6] dark:bg-[#111714] border-b border-[#D5DBD7] dark:border-[#2A3631]">
            <p className="text-xs text-[#141917] dark:text-[#E8ECEA] tabular-nums">
              {remainingForFreeShip === 0
                ? 'Unlocked free pan-India express shipping.'
                : `Add ${formatInr(remainingForFreeShip)} more for free shipping across India.`}
            </p>
            <div className="mt-2 h-1.5 bg-[#D5DBD7] dark:bg-[#2A3631] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1D3D31] dark:bg-[#5FA086] transition-all duration-300"
                style={{ width: `${shipProgress}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-base font-medium text-[#141917] dark:text-[#E8ECEA]">Your cart is empty</p>
              <p className="mt-1 text-sm text-[#4C5752] dark:text-[#9BA8A2]">
                Explore backpacks, boots, tents, and layers built for Indian trails.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 px-5 py-2.5 text-sm font-medium bg-[#1D3D31] dark:bg-[#2C5E4B] text-white rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] transition-colors"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.productId}
                className="flex gap-4 pb-4 border-b border-[#ECEFEE] dark:border-[#24302B] last:border-b-0"
              >
                <div className="w-20 h-20 rounded overflow-hidden bg-[#ECEFEE] dark:bg-[#1F2824] shrink-0">
                  <ProductVisual
                    src={item.product.images[0]}
                    alt={item.product.name}
                    visualKey={item.product.visualKey}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[#4C5752] dark:text-[#9BA8A2]">{item.product.categoryName}</p>
                      <h3 className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA] leading-snug truncate">
                        {item.product.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(item.productId)}
                      aria-label={`Remove ${item.product.name}`}
                      className="p-1 text-[#6B7771] dark:text-[#7B8A84] hover:text-[#8B2E24] dark:hover:text-[#E58D82] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="inline-flex items-center border border-[#D5DBD7] dark:border-[#2A3631] rounded bg-white dark:bg-[#111714]">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.productId, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="w-8 h-8 flex items-center justify-center text-[#141917] dark:text-[#E8ECEA] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-xs font-medium tabular-nums text-[#141917] dark:text-[#E8ECEA]">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={item.quantity >= item.product.stockQty}
                        onClick={() => onUpdateQty(item.productId, item.quantity + 1)}
                        aria-label="Increase quantity"
                        className="w-8 h-8 flex items-center justify-center text-[#141917] dark:text-[#E8ECEA] hover:bg-[#ECEFEE] dark:hover:bg-[#1F2824] disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-sm font-semibold text-[#141917] dark:text-[#E8ECEA] tabular-nums">
                      {formatInr(item.product.priceInr * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 ? (
          <div className="border-t border-[#D5DBD7] dark:border-[#2A3631] px-6 py-4 bg-[#F6F7F6] dark:bg-[#111714] space-y-4">
            <div>
              {appliedCoupon ? (
                <div className="flex items-center justify-between text-xs py-2 px-3 bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded">
                  <span className="font-medium text-[#1D3D31] dark:text-[#84B8A3]">
                    {appliedCoupon.code} applied · {appliedCoupon.label}
                  </span>
                  <button
                    type="button"
                    onClick={onClearCoupon}
                    className="text-[#4C5752] dark:text-[#9BA8A2] hover:text-[#141917] dark:hover:text-[#E8ECEA] underline"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <form onSubmit={handleApply} className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Coupon code (try TRAIL15)"
                    className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#161D1A] border border-[#D5DBD7] dark:border-[#2A3631] rounded text-[#141917] dark:text-[#E8ECEA] placeholder:text-[#6B7771] dark:placeholder:text-[#6B7B74] focus:outline-none focus:ring-2 focus:ring-[#1D3D31] dark:focus:ring-[#5FA086]"
                  />
                  <button
                    type="submit"
                    disabled={applyingCoupon}
                    className="px-4 py-2 text-xs font-medium bg-white dark:bg-[#1F2824] border border-[#141917] dark:border-[#4B6158] text-[#141917] dark:text-[#E8ECEA] rounded hover:bg-[#ECEFEE] dark:hover:bg-[#2A3631] transition-colors whitespace-nowrap shrink-0"
                  >
                    {applyingCoupon ? 'Checking' : 'Apply'}
                  </button>
                </form>
              )}
              {couponError ? (
                <p className="mt-1.5 text-xs text-[#8B2E24] dark:text-[#E58D82]">{couponError}</p>
              ) : null}
            </div>

            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#4C5752] dark:text-[#9BA8A2]">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatInr(subtotal)}</span>
              </div>
              {discount > 0 ? (
                <div className="flex justify-between text-[#1D3D31] dark:text-[#84B8A3]">
                  <span>Discount</span>
                  <span className="tabular-nums">-{formatInr(discount)}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-[#4C5752] dark:text-[#9BA8A2]">
                <span>Shipping</span>
                <span className="tabular-nums">{shipping === 0 ? 'Free' : formatInr(shipping)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#D5DBD7] dark:border-[#2A3631] font-semibold text-[#141917] dark:text-[#E8ECEA] text-base">
                <span>Total (incl. GST)</span>
                <span className="tabular-nums">{formatInr(total)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCheckout}
              className="w-full py-3 px-4 bg-[#1D3D31] dark:bg-[#2C5E4B] text-white text-sm font-medium rounded hover:bg-[#152E24] dark:hover:bg-[#36725B] transition-colors"
            >
              Proceed to Checkout
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
