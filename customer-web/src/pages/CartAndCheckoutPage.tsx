import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Trash2, Plus, Minus, ShieldCheck, CreditCard, Banknote, ArrowLeft } from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { CustomerHeader } from '../components/CustomerHeader';

interface ServerBill {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  gstAmount?: number;
  platformFee: number;
  convenienceFee?: number;
  totalAmount: number;
}

function normalizeBill(bill: ServerBill): ServerBill {
  if (typeof bill.convenienceFee === 'number') return bill;
  const foodPrice = Number(Math.max(0, bill.subtotal - (bill.discountAmount || 0)).toFixed(2));
  if (foodPrice <= 0) return { ...bill, convenienceFee: 0, gstAmount: 0 };
  const transactionFee = Number((foodPrice * 0.07).toFixed(2));
  const platformFee = Number((foodPrice * 0.01).toFixed(2));
  const infrastructureFee = 6;
  const applicationFee = Number((foodPrice * 0.01).toFixed(2));
  const applicationFeeGst = Number((applicationFee * 0.18).toFixed(2));
  const convenienceFee = Number((transactionFee + platformFee + infrastructureFee + applicationFee).toFixed(2));
  const convenienceFeeGst = Number((convenienceFee * 0.18).toFixed(2));
  const gstAmount = Number((convenienceFeeGst + applicationFeeGst).toFixed(2));
  const totalTaxAmount = Number(((bill.taxAmount || 0) + gstAmount).toFixed(2));
  const totalAmount = Number((foodPrice + (bill.taxAmount || 0) + convenienceFee + gstAmount).toFixed(2));
  return {
    ...bill,
    platformFee,
    convenienceFee,
    gstAmount,
    taxAmount: totalTaxAmount,
    totalAmount,
  };
}

export function CartPage() {
  const navigate = useNavigate();
  const { verifiedSeat, cart, updateCartQty, removeFromCart } = useSession();
  const [bill, setBill] = useState<ServerBill | null>(null);

  useEffect(() => {
    if (!verifiedSeat || cart.length === 0) {
      setBill(null);
      return;
    }
    api
      .post('/menu/validate-cart', {
        theatreId: verifiedSeat.theatre.id,
        items: cart.map((c) => ({
          productId: c.product._id,
          variantId: c.variant?._id,
          addonIds: c.addons.map((a) => a._id),
          quantity: c.quantity,
        })),
      })
      .then((res) => setBill(normalizeBill(res.data.data)))
      .catch(() => {});
  }, [cart, verifiedSeat]);

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-24">
      <CustomerHeader />
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Your Cart</h1>
          <Link to="/menu" className="text-xs text-[#E53935] font-semibold flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Continue Shopping
          </Link>
        </div>

        {cart.length === 0 ? (
          <div className="bg-[#151515] border border-white/10 rounded-2xl p-8 text-center space-y-4">
            <p className="text-sm text-[#777777]">Your cart is empty.</p>
            <Link to="/menu" className="inline-block px-6 py-3 rounded-xl bg-[#E53935] text-white font-bold text-sm">
              Browse Menu
            </Link>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {cart.map((c) => {
                const unit =
                  c.product.price +
                  (c.variant?.priceDelta || 0) +
                  c.addons.reduce((s, a) => s + a.price, 0);
                return (
                  <div key={c.key} className="bg-[#151515] border border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">{c.product.name}</div>
                      {c.variant && <div className="text-xs text-[#777777]">Size: {c.variant.name}</div>}
                      {c.addons.length > 0 && (
                        <div className="text-xs text-[#777777]">
                          + {c.addons.map((a) => a.name).join(', ')}
                        </div>
                      )}
                      <div className="text-xs font-semibold mt-1">₹{(unit * c.quantity).toFixed(2)}</div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center gap-2 bg-[#0B0B0B] border border-white/10 rounded-xl px-2.5 py-1.5">
                        <button onClick={() => updateCartQty(c.key, -1)}><Minus className="w-3.5 h-3.5" /></button>
                        <span className="text-xs font-bold w-4 text-center">{c.quantity}</span>
                        <button onClick={() => updateCartQty(c.key, 1)}><Plus className="w-3.5 h-3.5" /></button>
                      </div>
                      <button onClick={() => removeFromCart(c.key)} className="p-2 text-[#777777] hover:text-[#E53935]">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {bill && (
              <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 space-y-2.5 text-sm">
                <div className="text-xs font-bold uppercase text-[#777777] pb-1">Order Summary</div>
                <div className="flex justify-between text-[#777777]"><span>Food Price</span><span>₹{bill.subtotal.toFixed(2)}</span></div>
                {bill.discountAmount > 0 && (
                  <div className="flex justify-between text-[#16834A]"><span>Discount</span><span>-₹{bill.discountAmount.toFixed(2)}</span></div>
                )}
                <div className="flex justify-between text-[#777777]">
                  <span>Convenience Fee</span>
                  <span>₹{(bill.convenienceFee ?? bill.platformFee).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[#777777]">
                  <span>GST</span>
                  <span>₹{bill.taxAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-extrabold text-base pt-2 border-t border-white/10">
                  <span>Total Payable</span>
                  <span className="text-[#E53935]">₹{bill.totalAmount.toFixed(2)}</span>
                </div>
              </div>
            )}

            <button
              onClick={() => navigate('/checkout')}
              className="w-full py-4 rounded-2xl bg-[#E53935] hover:bg-[#d32f2f] text-white font-extrabold text-sm"
            >
              Proceed to Checkout
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const phoneSchema = z.object({
  fullName: z.string().min(2, 'Enter your full name'),
  mobileNumber: z.string().min(10, 'Enter a valid 10-digit mobile number'),
});

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export function CheckoutPage() {
  const navigate = useNavigate();
  const { verifiedSeat, cart, clearCart, user, setAuthSession, setSeatOrderingSessionId } = useSession();

  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cod'>('online');
  const [bill, setBill] = useState<ServerBill | null>(null);
  const [step, setStep] = useState<'details' | 'payment'>(user ? 'payment' : 'details');
  const [errorMsg, setErrorMsg] = useState('');
  const [processing, setProcessing] = useState(false);

  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof phoneSchema>>({
    resolver: zodResolver(phoneSchema),
    defaultValues: { fullName: user?.fullName || '', mobileNumber: user?.mobileNumber || '' },
  });

  useEffect(() => {
    if (user) setStep('payment');
  }, [user]);

  useEffect(() => {
    if (!verifiedSeat || cart.length === 0) return;
    api
      .post('/menu/validate-cart', {
        theatreId: verifiedSeat.theatre.id,
        items: cart.map((c) => ({
          productId: c.product._id,
          variantId: c.variant?._id,
          addonIds: c.addons.map((a) => a._id),
          quantity: c.quantity,
        })),
      })
      .then((res) => setBill(normalizeBill(res.data.data)));
  }, [cart, verifiedSeat]);

  if (!verifiedSeat || cart.length === 0) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
        <CustomerHeader />
        <div className="p-8 text-center text-sm text-[#777777]">
          No active cart to checkout. <Link to="/menu" className="text-[#E53935] underline">Return to Menu</Link>
        </div>
      </div>
    );
  }

  const onSaveCustomerDetails = async (values: z.infer<typeof phoneSchema>) => {
    setErrorMsg('');
    setProcessing(true);
    try {
      const res = await api.post('/auth/customer/quick-checkout', values);
      setAuthSession(res.data.data.token, res.data.data.user);
      setStep('payment');
    } catch {
      setErrorMsg('Please enter a valid name and 10-digit mobile number.');
    } finally {
      setProcessing(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!user) {
      setErrorMsg('Please verify your mobile number before placing the order.');
      return;
    }
    setErrorMsg('');
    setProcessing(true);
    try {
      const sessRes = await api.post('/qr/create-seat-session', { qrId: verifiedSeat.qrId });
      const sessionId = sessRes.data.data._id;
      setSeatOrderingSessionId(sessionId);

      const orderRes = await api.post('/orders', {
        seatOrderingSessionId: sessionId,
        paymentMethod,
        idempotencyKey: `${sessionId}-${Date.now()}`,
        items: cart.map((c) => ({
          productId: c.product._id,
          variantId: c.variant?._id,
          addonIds: c.addons.map((a) => a._id),
          quantity: c.quantity,
          specialInstructions: c.specialInstructions,
        })),
      });
      const order = orderRes.data.data.order;

      if (paymentMethod === 'cod') {
        clearCart();
        navigate(`/order-success/${order._id}`);
        return;
      }

      // Razorpay Web Checkout
      const payRes = await api.post('/payments/create', { orderId: order._id });
      const { razorpayOrderId, amount, currency, keyId } = payRes.data.data;

      if (window.Razorpay && keyId && keyId !== 'rzp_test_placeholder') {
        const rzp = new window.Razorpay({
          key: keyId,
          amount,
          currency,
          name: 'IN MY SCREEN',
          description: `${verifiedSeat.theatre.name} - Seat ${verifiedSeat.seat.seatCode}`,
          order_id: razorpayOrderId,
          prefill: { name: user.fullName, contact: user.mobileNumber, email: user.email },
          theme: { color: '#E53935' },
          handler: async (response: { razorpay_payment_id: string; razorpay_signature: string }) => {
            await api.post('/payments/verify', {
              orderId: order._id,
              razorpayOrderId,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            clearCart();
            navigate(`/order-success/${order._id}`);
          },
        });
        rzp.open();
      } else {
        // Development verification when Razorpay live keys are not yet configured
        await api.post('/payments/verify', {
          orderId: order._id,
          razorpayOrderId,
          razorpayPaymentId: `pay_web_dev_${Date.now()}`,
          razorpaySignature: 'dev_sig',
        });
        clearCart();
        navigate(`/order-success/${order._id}`);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setErrorMsg(msg || 'Checkout failed. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-24">
      <CustomerHeader />
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        <h1 className="text-xl font-bold">Checkout</h1>

        <div className="bg-[#151515] border border-white/10 rounded-2xl p-4 text-sm space-y-1">
          <div className="font-bold">{verifiedSeat.theatre.name} • {verifiedSeat.screen.name}</div>
          <div className="text-xs text-[#777777]">
            Delivering to <span className="text-[#E53935] font-bold">Seat {verifiedSeat.seat.seatCode}</span>
          </div>
        </div>

        {/* Step 1: Customer Name & Phone -> Next */}
        {step === 'details' || !user ? (
          <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldCheck className="w-4 h-4 text-[#16834A]" /> Step 1: Your Name & Mobile Number
            </div>
            <form onSubmit={handleSubmit(onSaveCustomerDetails)} className="space-y-3">
              <input
                {...register('fullName')}
                placeholder="Full Name"
                className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3.5 py-3 text-sm"
              />
              {errors.fullName && <p className="text-xs text-[#E53935]">{errors.fullName.message}</p>}
              <input
                {...register('mobileNumber')}
                placeholder="10-Digit Mobile Number"
                type="tel"
                className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3.5 py-3 text-sm"
              />
              {errors.mobileNumber && <p className="text-xs text-[#E53935]">{errors.mobileNumber.message}</p>}
              {errorMsg && <div className="p-3 rounded-xl bg-[#E53935]/15 border border-[#E53935] text-xs">{errorMsg}</div>}
              <button
                type="submit"
                disabled={processing}
                className="w-full py-3.5 rounded-xl bg-[#E53935] hover:bg-[#d32f2f] disabled:opacity-40 text-white font-bold text-sm"
              >
                {processing ? 'Please wait...' : 'Next →'}
              </button>
            </form>
          </div>
        ) : (
          <>
            <div className="bg-[#151515] border border-white/10 rounded-2xl p-4 flex justify-between items-center text-sm">
              <div>
                <div className="font-bold">{user.fullName}</div>
                <div className="text-xs text-[#777777]">{user.mobileNumber || user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => setStep('details')}
                className="text-xs text-[#E53935] font-semibold"
              >
                Edit
              </button>
            </div>

            {/* Step 2: Payment Method */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase text-[#777777]">Step 2: Select Payment Method</div>
              <label className={`flex items-center gap-3 p-4 rounded-2xl border cursor-pointer ${paymentMethod === 'online' ? 'bg-[#E53935]/10 border-[#E53935]' : 'bg-[#151515] border-white/10'}`}>
                <input type="radio" name="pay" checked={paymentMethod === 'online'} onChange={() => setPaymentMethod('online')} />
                <CreditCard className="w-5 h-5 text-[#E53935]" />
                <div>
                  <div className="text-sm font-bold">Razorpay Online Payment</div>
                  <div className="text-xs text-[#777777]">UPI, Credit/Debit Cards, NetBanking</div>
                </div>
              </label>

              {verifiedSeat.theatre.codEnabled && (
                <label className={`flex items-center gap-3 p-4 rounded-2xl border cursor-pointer ${paymentMethod === 'cod' ? 'bg-[#E53935]/10 border-[#E53935]' : 'bg-[#151515] border-white/10'}`}>
                  <input type="radio" name="pay" checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} />
                  <Banknote className="w-5 h-5 text-[#16834A]" />
                  <div>
                    <div className="text-sm font-bold">Cash on Delivery (COD)</div>
                    <div className="text-xs text-[#777777]">Pay cash at your seat upon delivery</div>
                  </div>
                </label>
              )}
            </div>

            {bill && (
              <div className="bg-[#151515] border border-white/10 rounded-2xl p-4 space-y-2 text-xs">
                <div className="text-xs font-bold uppercase text-[#777777] pb-1">Order Summary</div>
                <div className="flex justify-between text-[#777777]"><span>Food Price</span><span>₹{bill.subtotal.toFixed(2)}</span></div>
                {bill.discountAmount > 0 && (
                  <div className="flex justify-between text-[#16834A]"><span>Discount</span><span>-₹{bill.discountAmount.toFixed(2)}</span></div>
                )}
                <div className="flex justify-between text-[#777777]">
                  <span>Convenience Fee</span>
                  <span>₹{(bill.convenienceFee ?? bill.platformFee).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[#777777]">
                  <span>GST</span>
                  <span>₹{bill.taxAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-sm font-black pt-2 border-t border-white/10">
                  <span>Total Payable</span>
                  <span className="text-lg text-[#E53935]">₹{bill.totalAmount.toFixed(2)}</span>
                </div>
              </div>
            )}

            {errorMsg && <div className="p-3 rounded-xl bg-[#E53935]/15 border border-[#E53935] text-xs">{errorMsg}</div>}

            <button
              onClick={handlePlaceOrder}
              disabled={processing}
              className="w-full py-4 rounded-2xl bg-[#E53935] hover:bg-[#d32f2f] disabled:opacity-40 text-white font-extrabold text-sm"
            >
              {processing
                ? 'Processing...'
                : paymentMethod === 'online'
                ? `PAY NOW • ₹${bill?.totalAmount.toFixed(2) || ''}`
                : `PLACE ORDER • ₹${bill?.totalAmount.toFixed(2) || ''}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
