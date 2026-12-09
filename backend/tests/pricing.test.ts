import { calculateOrderFees, getOrderFeeDeduction } from '../src/utils/pricing';
import { calculatePartnerAdQuote } from '../src/utils/adPricing';
import { normalizeFeeConfig } from '../src/services/feeConfigService';

describe('Customer Fee Structure & Order Summary Pricing', () => {
  test('1. matches exact ₹100.00 example from Fee Structure and Order Summary', () => {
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

  test('2. returns all zeros when food price is 0', () => {
    const res = calculateOrderFees(0);
    expect(res.convenienceFee).toBe(0);
    expect(res.gstAmount).toBe(0);
    expect(res.totalAmount).toBe(0);
  });

  test('3. scales dynamically with food price and preserves item tax', () => {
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

  test('4. matches exact ₹150.00 Puffs example', () => {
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

  test('5. getOrderFeeDeduction falls back to legacy platformFee when convenienceFee is 0', () => {
    expect(getOrderFeeDeduction({ convenienceFee: 0, gstAmount: 0, platformFee: 1 })).toBe(1);
  });

  test('6. calculatePartnerAdQuote — weekly 10s, 1 screen, 4 shows/day', () => {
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

  test('7. custom feeConfig overrides default rates correctly', () => {
    const res = calculateOrderFees(200, 0, {
      transactionFeePercent: 5,
      platformFeePercent: 2,
      infrastructureFeeFixed: 10,
      applicationFeePercent: 2,
      gstPercent: 18,
    });
    expect(res.transactionFee).toBe(10);    // 5% of 200
    expect(res.platformFee).toBe(4);         // 2% of 200
    expect(res.infrastructureFee).toBe(10);  // fixed
    expect(res.applicationFee).toBe(4);      // 2% of 200
    expect(res.convenienceFee).toBe(28);     // 10+4+10+4
    expect(res.applicationFeeGst).toBe(0.72); // 18% of 4
    expect(res.convenienceFeeGst).toBe(5.04); // 18% of 28
    expect(res.gstAmount).toBe(5.76);         // 5.04 + 0.72
    expect(res.totalAmount).toBe(233.76);     // 200 + 28 + 5.76
  });

  test('8. calculatePartnerAdQuote — single_show mode uses 1 show/day', () => {
    const quote = calculatePartnerAdQuote({
      pricePerShow10s: 100,
      showsPerDay: 4,
      durationSeconds: 10,
      bookingPeriod: 'week',
      showMode: 'single_show',
      numberOfScreens: 1,
    });
    // single_show => 1 show/day × 7 days × 1 screen = 7 shows
    expect(quote.totalShows).toBe(7);
    expect(quote.perShowRate).toBe(100);
    expect(quote.baseAdPrice).toBe(700);
    expect(quote.fees.totalAmount).toBeGreaterThan(700);
  });

  test('9. calculatePartnerAdQuote — 30s ad scales 3× from 10s base rate', () => {
    const quote = calculatePartnerAdQuote({
      pricePerShow10s: 50,
      showsPerDay: 4,
      durationSeconds: 30,
      bookingPeriod: 'day',
      showMode: 'all_shows',
      numberOfScreens: 1,
    });
    // 30s = 3× 10s rate = ₹150/show, 4 shows/day × 1 day × 1 screen = 4 shows
    expect(quote.perShowRate).toBe(150);
    expect(quote.totalShows).toBe(4);
    expect(quote.baseAdPrice).toBe(600);
    expect(quote.maxVideoMb).toBe(50);
    // fees must be non-zero and total must equal base + convenience + gst
    expect(quote.fees.totalAmount).toBe(
      Number((quote.baseAdPrice + quote.fees.convenienceFee + quote.fees.gstAmount).toFixed(2))
    );
  });

  test('10. normalizeFeeConfig clamps bad values to defaults and accepts valid overrides', () => {
    // Negative and NaN values must fall back to defaults
    const cfg = normalizeFeeConfig({ transactionFeePercent: -5, platformFeePercent: NaN, gstPercent: 0 });
    expect(cfg.transactionFeePercent).toBe(7);  // falls back to default
    expect(cfg.platformFeePercent).toBe(1);     // falls back to default
    expect(cfg.gstPercent).toBe(0);             // 0 is valid (≥0), accepted as-is

    // Valid partial overrides are preserved
    const cfg2 = normalizeFeeConfig({ transactionFeePercent: 10, infrastructureFeeFixed: 8 });
    expect(cfg2.transactionFeePercent).toBe(10);
    expect(cfg2.infrastructureFeeFixed).toBe(8);
    expect(cfg2.platformFeePercent).toBe(1);    // unchanged default
    expect(cfg2.applicationFeePercent).toBe(1); // unchanged default
    expect(cfg2.gstPercent).toBe(18);           // unchanged default
  });
});
