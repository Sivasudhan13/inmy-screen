import { calculateOrderFees, getOrderFeeDeduction } from '../src/utils/pricing';
import { calculatePartnerAdQuote } from '../src/utils/adPricing';

describe('Customer Fee Structure & Order Summary Pricing', () => {
  test('matches exact ₹100.00 example from Fee Structure and Order Summary', () => {
    const res = calculateOrderFees(100);
    expect(res.foodPrice).toBe(100);
    expect(res.transactionFee).toBe(7);
    expect(res.platformFee).toBe(1);
    expect(res.infrastructureFee).toBe(6);
    expect(res.applicationFee).toBe(1);
    expect(res.applicationFeeGst).toBe(0.18);
    expect(res.applicationFeeWithGst).toBe(1.18);
    expect(res.convenienceFee).toBe(15);
    expect(res.convenienceFeeGst).toBe(2.7);
    expect(res.gstAmount).toBe(2.88);
    expect(res.totalTaxAmount).toBe(2.88);
    expect(res.totalAmount).toBe(117.88);
  });

  test('returns zeros when food price is 0', () => {
    const res = calculateOrderFees(0);
    expect(res.convenienceFee).toBe(0);
    expect(res.gstAmount).toBe(0);
    expect(res.totalAmount).toBe(0);
  });

  test('scales dynamically with partner food price and preserves item tax', () => {
    const res = calculateOrderFees(250, 12.5);
    expect(res.transactionFee).toBe(17.5);
    expect(res.platformFee).toBe(2.5);
    expect(res.infrastructureFee).toBe(6);
    expect(res.applicationFee).toBe(2.5);
    expect(res.applicationFeeGst).toBe(0.45);
    expect(res.convenienceFee).toBe(28.5);
    expect(res.convenienceFeeGst).toBe(5.13);
    expect(res.gstAmount).toBe(5.58);
    expect(res.totalTaxAmount).toBe(18.08);
    expect(res.totalAmount).toBe(296.58);
  });

  test('matches exact ₹150.00 Puffs example', () => {
    const res = calculateOrderFees(150);
    expect(res.foodPrice).toBe(150);
    expect(res.transactionFee).toBe(10.5);
    expect(res.platformFee).toBe(1.5);
    expect(res.infrastructureFee).toBe(6);
    expect(res.applicationFee).toBe(1.5);
    expect(res.applicationFeeGst).toBe(0.27);
    expect(res.applicationFeeWithGst).toBe(1.77);
    expect(res.convenienceFee).toBe(19.5);
    expect(res.convenienceFeeGst).toBe(3.51);
    expect(res.gstAmount).toBe(3.78);
    expect(res.totalAmount).toBe(173.28);
    expect(getOrderFeeDeduction(res)).toBe(23.28);
  });

  test('getOrderFeeDeduction falls back to legacy platformFee when convenienceFee is 0', () => {
    expect(getOrderFeeDeduction({ convenienceFee: 0, gstAmount: 0, platformFee: 1 })).toBe(1);
  });

  test('calculatePartnerAdQuote computes partner per-show rate (₹89.29/show × 28 shows = ₹2,500.12) with fees', () => {
    const quote = calculatePartnerAdQuote({
      pricePerShow10s: 89.29,
      showsPerDay: 4,
      durationSeconds: 10,
      bookingPeriod: 'week',
      showMode: 'all_shows',
      numberOfScreens: 1,
    });
    expect(quote.totalShows).toBe(28);
    expect(quote.perShowRate).toBe(89.29);
    expect(quote.baseAdPrice).toBe(2500.12);
    expect(quote.maxVideoMb).toBe(15);
    expect(quote.fees.convenienceFee).toBeGreaterThan(0);
    expect(quote.fees.gstAmount).toBeGreaterThan(0);
    expect(quote.fees.totalAmount).toBe(
      Number((quote.baseAdPrice + quote.fees.convenienceFee + quote.fees.gstAmount).toFixed(2))
    );
  });
});
