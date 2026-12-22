import { useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, X } from 'lucide-react';
import type { AddressDTO, CartItemDTO, OrderDTO } from '../types/shop.ts';
import { formatInr } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';

interface CheckoutModalProps {
  open: boolean;
  items: CartItemDTO[];
  appliedCoupon: { code: string; discountInr: number; label: string } | null;
  onClose: () => void;
  onOrderSuccess: (order: OrderDTO) => void;
}

interface PendingRazorpayState {
  order: OrderDTO;
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  mode: 'live_test' | 'sandbox_test';
}

export function CheckoutModal({
  open,
  items,
  appliedCoupon,
  onClose,
  onOrderSuccess,
}: CheckoutModalProps) {
  const [savedAddresses, setSavedAddresses] = useState<AddressDTO[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [useNewAddress, setUseNewAddress] = useState(false);

  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Maharashtra');
  const [pincode, setPincode] = useState('');
  const [saveAddress, setSaveAddress] = useState(true);

  const [paymentMethod, setPaymentMethod] = useState<'RAZORPAY' | 'COD'>('RAZORPAY');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pendingRazorpay, setPendingRazorpay] = useState<PendingRazorpayState | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderDTO | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmedOrder(null);
    setPendingRazorpay(null);
    void (async () => {
      try {
        const res = await authFetch('/api/addresses');
        if (!res.ok) return;
        const data = (await res.json()) as { addresses: AddressDTO[] };
        setSavedAddresses(data.addresses);
        if (data.addresses.length > 0) {
          const def = data.addresses.find((a) => a.isDefault) ?? data.addresses[0]!;
          setSelectedAddressId(def.id);
          setUseNewAddress(false);
        } else {
          setUseNewAddress(true);
        }
      } catch {
        setUseNewAddress(true);
      }
    })();
  }, [open]);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.priceInr * item.quantity, 0);
  const discount = appliedCoupon ? appliedCoupon.discountInr : 0;
  const taxable = Math.max(0, subtotal - discount);
  const shipping = taxable === 0 || taxable >= 4999 ? 0 : 199;
  const total = taxable + shipping;

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      let shippingAddress;
      let addressId: number | null = null;

      if (!useNewAddress && selectedAddressId) {
        const addr = savedAddresses.find((a) => a.id === selectedAddressId);
        if (!addr) {
          setError('Please select a shipping address.');
          setSubmitting(false);
          return;
        }
        addressId = addr.id;
        shippingAddress = {
          recipientName: addr.recipientName,
          phone: addr.phone,
          line1: addr.line1,
          line2: addr.line2,
          city: addr.city,
          state: addr.state,
          pincode: addr.pincode,
        };
      } else {
        shippingAddress = {
          recipientName,
          phone,
          line1,
          line2,
          city,
          state: stateName,
          pincode,
        };
        if (saveAddress) {
          await authFetch('/api/addresses', {
            method: 'POST',
            body: JSON.stringify({ ...shippingAddress, label: 'Home' }),
          }).catch(() => {});
        }
      }

      const res = await authFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          paymentMethod,
          couponCode: appliedCoupon?.code ?? null,
          notes,
          shippingAddress,
          addressId,
        }),
      });
      const data = (await res.json()) as {
        order?: OrderDTO;
        razorpay?: { keyId: string; orderId: string; amountPaise: number; currency: string; mode: 'live_test' | 'sandbox_test' } | null;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setError(data.error ?? 'Could not create order.');
        return;
      }

      if (paymentMethod === 'COD') {
        setConfirmedOrder(data.order);
        onOrderSuccess(data.order);
      } else if (data.razorpay) {
        setPendingRazorpay({
          order: data.order,
          keyId: data.razorpay.keyId,
          razorpayOrderId: data.razorpay.orderId,
          amountPaise: data.razorpay.amountPaise,
          mode: data.razorpay.mode,
        });
      }
    } catch {
      setError('Checkout request failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSandboxVerify(simulateFailure: boolean) {
    if (!pendingRazorpay) return;
    setVerifying(true);
    setError(null);
    try {
      const signRes = await authFetch('/api/payments/razorpay/sandbox-complete', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: pendingRazorpay.order.orderNumber,
          razorpayOrderId: pendingRazorpay.razorpayOrderId,
          simulateFailure,
        }),
      });
      const signData = (await signRes.json()) as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
        error?: string;
      };
      if (!signRes.ok || !signData.razorpay_signature) {
        setError(signData.error ?? 'Could not generate test payment callback.');
        return;
      }

      const verifyRes = await authFetch('/api/payments/razorpay/verify', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: pendingRazorpay.order.orderNumber,
          razorpay_order_id: signData.razorpay_order_id,
          razorpay_payment_id: signData.razorpay_payment_id,
          razorpay_signature: signData.razorpay_signature,
        }),
      });
      const verifyData = (await verifyRes.json()) as { verified?: boolean; order?: OrderDTO; error?: string };
      if (!verifyRes.ok || !verifyData.verified || !verifyData.order) {
        setError(verifyData.error ?? 'Server rejected invalid payment signature.');
        return;
      }

      setPendingRazorpay(null);
      setConfirmedOrder(verifyData.order);
      onOrderSuccess(verifyData.order);
    } catch {
      setError('Payment verification request failed.');
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Checkout">
      <div className="fixed inset-0 bg-[#141917]/55 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-md border border-[#D5DBD7] shadow-2xl">
        <div className="px-6 py-4 border-b border-[#D5DBD7] flex items-center justify-between sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-[#141917]">
            {confirmedOrder
              ? 'Order Confirmed'
              : pendingRazorpay
                ? 'Razorpay Test-Mode Verification'
                : 'Checkout'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="h-9 w-9 flex items-center justify-center rounded-md text-[#4C5752] hover:bg-[#ECEFEE]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {confirmedOrder ? (
            <div className="space-y-6">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-[#1D3D31] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xl font-semibold text-[#141917]">
                    Order {confirmedOrder.orderNumber} Confirmed
                  </h3>
                  <p className="mt-1 text-sm text-[#4C5752]">
                    {confirmedOrder.paymentMethod === 'RAZORPAY'
                      ? 'Payment signature verified on the server via HMAC-SHA256. Preparing dispatch.'
                      : 'Cash on Delivery confirmed. Please keep exact change ready at delivery.'}
                  </p>
                </div>
              </div>

              <div className="bg-[#F6F7F6] border border-[#D5DBD7] rounded-md p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#4C5752]">Tracking Reference</span>
                  <span className="font-mono font-medium text-[#141917]">
                    {confirmedOrder.trackingNumber ?? 'Assigning shortly'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4C5752]">Payment Status</span>
                  <span className="font-medium text-[#1D3D31]">{confirmedOrder.paymentStatus}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4C5752]">Order Total</span>
                  <span className="font-semibold text-[#141917] tabular-nums">
                    {formatInr(confirmedOrder.totalInr)}
                  </span>
                </div>
              </div>

              <div className="text-sm">
                <h4 className="font-semibold text-[#141917] mb-2">Delivering To</h4>
                <p className="text-[#4C5752] leading-relaxed">
                  {confirmedOrder.shippingSnapshot.recipientName} · {confirmedOrder.shippingSnapshot.phone}
                  <br />
                  {confirmedOrder.shippingSnapshot.line1}
                  {confirmedOrder.shippingSnapshot.line2 ? `, ${confirmedOrder.shippingSnapshot.line2}` : ''}
                  <br />
                  {confirmedOrder.shippingSnapshot.city}, {confirmedOrder.shippingSnapshot.state}{' '}
                  {confirmedOrder.shippingSnapshot.pincode}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 bg-[#1D3D31] text-white text-sm font-medium rounded hover:bg-[#152E24]"
              >
                Done
              </button>
            </div>
          ) : pendingRazorpay ? (
            <div className="space-y-5">
              <div className="bg-[#F6F7F6] border border-[#D5DBD7] rounded-md p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#141917]">Zanskar Gear India</span>
                  <span className="text-xs font-medium text-[#B45A1C]">
                    {pendingRazorpay.mode === 'live_test' ? 'Razorpay Test Mode' : 'Razorpay Sandbox Mode'}
                  </span>
                </div>
                <div className="flex justify-between text-[#4C5752]">
                  <span>Order Ref</span>
                  <span className="font-mono text-[#141917]">{pendingRazorpay.order.orderNumber}</span>
                </div>
                <div className="flex justify-between text-[#4C5752]">
                  <span>Gateway Order ID</span>
                  <span className="font-mono text-xs text-[#141917]">{pendingRazorpay.razorpayOrderId}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#D5DBD7] font-semibold text-[#141917]">
                  <span>Server-Computed Amount</span>
                  <span className="tabular-nums">{formatInr(pendingRazorpay.amountPaise / 100)}</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-xs text-[#4C5752]">
                <ShieldCheck className="w-4 h-4 text-[#1D3D31] shrink-0 mt-0.5" />
                <p>
                  This step runs real server-side HMAC-SHA256 verification against{' '}
                  <span className="font-mono">razorpay_order_id|razorpay_payment_id</span>. The backend never
                  trusts client-reported payment success.
                </p>
              </div>

              {error ? (
                <div className="p-3 bg-[#FDF2F2] border border-[#E5B8B8] rounded text-xs text-[#8B2E24]">
                  {error}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleSandboxVerify(false)}
                  className="py-3 px-4 bg-[#1D3D31] text-white text-sm font-medium rounded hover:bg-[#152E24] disabled:opacity-60"
                >
                  {verifying ? 'Verifying...' : 'Authorize & Verify Payment'}
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleSandboxVerify(true)}
                  className="py-3 px-4 bg-white border border-[#D5DBD7] text-[#8B2E24] text-sm font-medium rounded hover:bg-[#FDF2F2] disabled:opacity-60"
                >
                  Test Tampered Signature
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePlaceOrder} className="space-y-6">
              {error ? (
                <div className="p-3 bg-[#FDF2F2] border border-[#E5B8B8] rounded text-xs text-[#8B2E24]">
                  {error}
                </div>
              ) : null}

              {/* Shipping Address */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#141917]">Shipping Address (India)</h3>
                  {savedAddresses.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setUseNewAddress((v) => !v)}
                      className="text-xs font-medium text-[#1D3D31] underline"
                    >
                      {useNewAddress ? 'Choose saved address' : 'Add new address'}
                    </button>
                  ) : null}
                </div>

                {!useNewAddress && savedAddresses.length > 0 ? (
                  <div className="space-y-2">
                    {savedAddresses.map((addr) => (
                      <label
                        key={addr.id}
                        className={`flex items-start gap-3 p-3.5 border rounded-md cursor-pointer transition-colors ${
                          selectedAddressId === addr.id
                            ? 'border-[#1D3D31] bg-[#F6F7F6]'
                            : 'border-[#D5DBD7] hover:border-[#9AA7A0]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="address"
                          checked={selectedAddressId === addr.id}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-1 accent-[#1D3D31]"
                        />
                        <div className="text-xs leading-relaxed">
                          <p className="font-semibold text-[#141917]">
                            {addr.label} · {addr.recipientName} ({addr.phone})
                          </p>
                          <p className="text-[#4C5752]">
                            {addr.line1}
                            {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} — {addr.pincode}
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      required
                      type="text"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Recipient full name"
                      className="px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                    />
                    <input
                      required
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Mobile number (+91)"
                      className="px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                    />
                    <input
                      required
                      type="text"
                      value={line1}
                      onChange={(e) => setLine1(e.target.value)}
                      placeholder="Flat / House No., Street"
                      className="sm:col-span-2 px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                    />
                    <input
                      type="text"
                      value={line2}
                      onChange={(e) => setLine2(e.target.value)}
                      placeholder="Landmark / Locality (optional)"
                      className="sm:col-span-2 px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                    />
                    <input
                      required
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City"
                      className="px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                    />
                    <input
                      required
                      type="text"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="State"
                      className="px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                    />
                    <input
                      required
                      pattern="\d{6}"
                      maxLength={6}
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="6-digit PIN code"
                      className="px-3 py-2 text-sm border border-[#D5DBD7] rounded font-mono focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                    />
                    <label className="flex items-center gap-2 text-xs text-[#4C5752]">
                      <input
                        type="checkbox"
                        checked={saveAddress}
                        onChange={(e) => setSaveAddress(e.target.checked)}
                        className="accent-[#1D3D31]"
                      />
                      Save to my addresses
                    </label>
                  </div>
                )}
              </div>

              {/* Payment Method */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[#141917]">Payment Method</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`p-3.5 border rounded-md cursor-pointer transition-colors ${
                      paymentMethod === 'RAZORPAY'
                        ? 'border-[#1D3D31] bg-[#F6F7F6]'
                        : 'border-[#D5DBD7]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="payment"
                        checked={paymentMethod === 'RAZORPAY'}
                        onChange={() => setPaymentMethod('RAZORPAY')}
                        className="accent-[#1D3D31]"
                      />
                      <span className="text-sm font-semibold text-[#141917]">Razorpay (UPI / Card)</span>
                    </div>
                    <p className="mt-1 pl-5 text-xs text-[#4C5752]">
                      Server-verified test-mode checkout
                    </p>
                  </label>
                  <label
                    className={`p-3.5 border rounded-md cursor-pointer transition-colors ${
                      paymentMethod === 'COD' ? 'border-[#1D3D31] bg-[#F6F7F6]' : 'border-[#D5DBD7]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="payment"
                        checked={paymentMethod === 'COD'}
                        onChange={() => setPaymentMethod('COD')}
                        className="accent-[#1D3D31]"
                      />
                      <span className="text-sm font-semibold text-[#141917]">Cash on Delivery</span>
                    </div>
                    <p className="mt-1 pl-5 text-xs text-[#4C5752]">Pay upon courier delivery</p>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141917] mb-1">
                  Delivery Note (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Base camp pickup date or gate instructions"
                  className="w-full px-3 py-2 text-sm border border-[#D5DBD7] rounded focus:outline-none focus:ring-2 focus:ring-[#1D3D31]"
                />
              </div>

              {/* Order Summary */}
              <div className="bg-[#F6F7F6] border border-[#D5DBD7] rounded-md p-4 space-y-2 text-sm">
                <div className="flex justify-between text-[#4C5752]">
                  <span>Items ({items.reduce((s, i) => s + i.quantity, 0)})</span>
                  <span className="tabular-nums">{formatInr(subtotal)}</span>
                </div>
                {discount > 0 ? (
                  <div className="flex justify-between text-[#1D3D31]">
                    <span>Coupon ({appliedCoupon?.code})</span>
                    <span className="tabular-nums">-{formatInr(discount)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-[#4C5752]">
                  <span>Shipping</span>
                  <span className="tabular-nums">{shipping === 0 ? 'Free' : formatInr(shipping)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#D5DBD7] font-semibold text-[#141917] text-base">
                  <span>Payable Total</span>
                  <span className="tabular-nums">{formatInr(total)}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 bg-[#1D3D31] text-white text-sm font-medium rounded hover:bg-[#152E24] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Creating Order...'
                    : paymentMethod === 'RAZORPAY'
                      ? `Continue to Payment · ${formatInr(total)}`
                      : `Place COD Order · ${formatInr(total)}`}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
