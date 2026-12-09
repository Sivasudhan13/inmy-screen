import { calculateOrderFees, getOrderFeeDeduction } from '../src/utils/pricing';
import { calculatePartnerAdQuote } from '../src/utils/adPricing';
import { normalizeFeeConfig } from '../src/services/feeConfigService';

/**
 * Food Order fee structure (new):
 *   Payment Gateway Recovery: 7%
 *   Platform Fee:             1% (minimum ₹2)
 *   Infrastructure Fee:       ₹3.5 (fixed)
 *   Application Fee:          0% (disabled)
 *   GST:                      18% on convenience fee
 *
 * Advertisements continue to use calculatePartnerAdQuote (unchanged).
 */
describe('Customer Fee Structure & Order Summary Pricing', () => {

  // ── Food Order tests ──────────────────────────────────────────────────────

  test('1. ₹100 food — platform min ₹2 applies (1% = ₹1 < min ₹2)', () => {
    const res = calculateOrderFees(100);
    expect(res.foodPrice).toBe(100);
    expect(res.transactionFee).toBe(7);          // 7% of 100
    expect(res.platformFee).toBe(2);              // 1%=₹1, but min=₹2 → ₹2
    expect(res.infrastructureFee).toBe(3.5);
    expect(res.applicationFee).toBe(0);           // disabled
    expect(res.applicationFeeGst).toBe(0);
    expect(res.applicationFeeWithGst).toBe(0);
    expect(res.convenienceFee).toBe(12.5);        // 7+2+3.5+0
    expect(res.convenienceFeeGst).toBe(2.25);     // 18% of 12.5
    expect(res.gstAmount).toBe(2.25);
    expect(res.totalTaxAmount).toBe(2.25);
    expect(res.totalAmount).toBe(114.75);         // 100+12.5+2.25
  });

  test('2. ₹0 food — all fees are zero', () => {
    const res = calculateOrderFees(0);
    expect(res.convenienceFee).toBe(0);
    expect(res.gstAmount).toBe(0);
    expect(res.totalAmount).toBe(0);
  });

  test('3. ₹200 food — platform 1%=₹2 exactly hits the minimum', () => {
    const res = calculateOrderFees(200);
    expect(res.transactionFee).toBe(14);           // 7% of 200
    expect(res.platformFee).toBe(2);               // 1%=₹2 = min ₹2 → ₹2
    expect(res.infrastructureFee).toBe(3.5);
    expect(res.applicationFee).toBe(0);
    expect(res.convenienceFee).toBe(19.5);         // 14+2+3.5
    expect(res.convenienceFeeGst).toBe(3.51);      // 18% of 19.5
    expect(res.gstAmount).toBe(3.51);
    expect(res.totalAmount).toBe(223.01);          // 200+19.5+3.51
  });

  test('4. ₹300 food — platform 1%=₹3 exceeds minimum, min does not apply', () => {
    const res = calculateOrderFees(300);
    expect(res.transactionFee).toBe(21);           // 7% of 300
    expect(res.platformFee).toBe(3);               // 1%=₹3 > min ₹2 → ₹3
    expect(res.infrastructureFee).toBe(3.5);
    expect(res.applicationFee).toBe(0);
    expect(res.convenienceFee).toBe(27.5);         // 21+3+3.5
    expect(res.convenienceFeeGst).toBe(4.95);      // 18% of 27.5
    expect(res.gstAmount).toBe(4.95);
    expect(res.totalAmount).toBe(332.45);          // 300+27.5+4.95
  });

  test('5. ₹300 food with item tax — item tax added to totalAmount', () => {
    const res = calculateOrderFees(300, 15);
    expect(res.transactionFee).toBe(21);
    expect(res.platformFee).toBe(3);
    expect(res.convenienceFee).toBe(27.5);
    expect(res.gstAmount).toBe(4.95);
    expect(res.totalTaxAmount).toBe(19.95);        // itemTax(15) + gst(4.95)
    expect(res.totalAmount).toBe(347.45);          // 300+15+27.5+4.95
  });

  test('6. getOrderFeeDeduction uses convenienceFee+gstAmount when present', () => {
    const res = calculateOrderFees(100);
    expect(getOrderFeeDeduction(res)).toBe(14.75); // 12.5+2.25
  });

  test('7. getOrderFeeDeduction falls back to legacy platformFee when convenienceFee is 0', () => {
    expect(getOrderFeeDeduction({ convenienceFee: 0, gstAmount: 0, platformFee: 1 })).toBe(1);
  });

  test('8. custom feeConfig — all rates overridable, platformFeeMinimum respected', () => {
    // platformFeeMinimum=5, 2%×200=₹4 < ₹5 → platform=₹5
    const res = calculateOrderFees(200, 0, {
      transactionFeePercent: 5,
      platformFeePercent: 2,
      platformFeeMinimum: 5,
      infrastructureFeeFixed: 4,
      applicationFeePercent: 0,
      gstPercent: 18,
    });
    expect(res.transactionFee).toBe(10);       // 5% of 200
    expect(res.platformFee).toBe(5);            // 2%=₹4 < min ₹5 → ₹5
    expect(res.infrastructureFee).toBe(4);
    expect(res.applicationFee).toBe(0);
    expect(res.convenienceFee).toBe(19);        // 10+5+4
    expect(res.convenienceFeeGst).toBe(3.42);  // 18% of 19
    expect(res.gstAmount).toBe(3.42);
    expect(res.totalAmount).toBe(222.42);       // 200+19+3.42
  });

  // ── Advertisement tests (calculatePartnerAdQuote — unchanged) ─────────────

  test('9. Ad quote — weekly 10s, 1 screen, 4 shows/day', () => {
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

  test('10. normalizeFeeConfig — invalid values fall back to defaults, valid ones preserved', () => {
    const cfg = normalizeFeeConfig({ transactionFeePercent: -5, platformFeePercent: NaN, gstPercent: 0 });
    expect(cfg.transactionFeePercent).toBe(7);   // negative → default
    expect(cfg.platformFeePercent).toBe(1);       // NaN → default
    expect(cfg.gstPercent).toBe(0);               // 0 is valid (≥0), accepted
    expect(cfg.platformFeeMinimum).toBe(2);        // default
    expect(cfg.infrastructureFeeFixed).toBe(3.5); // default

    const cfg2 = normalizeFeeConfig({ transactionFeePercent: 10, platformFeeMinimum: 3, infrastructureFeeFixed: 5 });
    expect(cfg2.transactionFeePercent).toBe(10);
    expect(cfg2.platformFeeMinimum).toBe(3);
    expect(cfg2.infrastructureFeeFixed).toBe(5);
    expect(cfg2.platformFeePercent).toBe(1);       // unchanged
    expect(cfg2.applicationFeePercent).toBe(0);    // unchanged (0 = disabled)
    expect(cfg2.gstPercent).toBe(18);              // unchanged
  });
});
