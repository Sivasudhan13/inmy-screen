import { calculateOrderFees, FeeConfig, OrderFeeBreakdown } from './pricing';

export type AdDurationSeconds = 10 | 15 | 20 | 30 | 60;
export type AdBookingPeriod = 'day' | 'week' | 'month';
export type AdShowMode = 'all_shows' | 'single_show';

export const AD_DURATION_MAX_MB: Record<AdDurationSeconds, number> = {
  10: 15,
  15: 25,
  20: 35,
  30: 50,
  60: 100,
};

export const AD_DURATIONS: { seconds: AdDurationSeconds; label: string; note: string; maxMb: number }[] = [
  { seconds: 10, label: '10 Seconds', note: 'Short advertisement', maxMb: AD_DURATION_MAX_MB[10] },
  { seconds: 15, label: '15 Seconds', note: 'Small business promotion', maxMb: AD_DURATION_MAX_MB[15] },
  { seconds: 20, label: '20 Seconds', note: 'Extended brand spot', maxMb: AD_DURATION_MAX_MB[20] },
  { seconds: 30, label: '30 Seconds', note: 'Standard promotional video', maxMb: AD_DURATION_MAX_MB[30] },
  { seconds: 60, label: '60 Seconds', note: 'Longer promotional video', maxMb: AD_DURATION_MAX_MB[60] },
];

export interface PartnerAdQuoteInput {
  pricePerShow10s: number;
  showsPerDay?: number;
  durationPrices?: Partial<Record<AdDurationSeconds, number>>;
  durationSeconds: AdDurationSeconds;
  bookingPeriod: AdBookingPeriod;
  showMode: AdShowMode;
  numberOfScreens: number;
}

export interface AdQuoteResult {
  durationSeconds: AdDurationSeconds;
  bookingPeriod: AdBookingPeriod;
  showMode: AdShowMode;
  numberOfScreens: number;
  showsPerDay: number;
  days: number;
  totalShows: number;
  perShowRate: number;
  baseAdPrice: number;
  maxVideoMb: number;
  fees: OrderFeeBreakdown;
}

const round2 = (v: number): number => Number(v.toFixed(2));

/**
 * Computes theatre screen ad quote from partner-configured per-show pricing
 * and applies the standard Convenience Fee + GST breakdown.
 */
export function calculatePartnerAdQuote(
  input: PartnerAdQuoteInput,
  feeConfig?: Partial<FeeConfig>
): AdQuoteResult {
  const screens = Math.max(1, Math.min(50, Math.floor(input.numberOfScreens || 1)));
  const configuredShowsPerDay = Math.max(1, Math.min(12, Math.floor(input.showsPerDay || 4)));
  const days = input.bookingPeriod === 'day' ? 1 : input.bookingPeriod === 'month' ? 28 : 7;
  const showsPerDay = input.showMode === 'single_show' ? 1 : configuredShowsPerDay;
  const totalShows = days * showsPerDay * screens;

  const customPerShow = input.durationPrices?.[input.durationSeconds];
  const perShowRate =
    typeof customPerShow === 'number' && customPerShow > 0
      ? round2(customPerShow)
      : round2(input.pricePerShow10s * (input.durationSeconds / 10));

  const baseAdPrice = round2(perShowRate * totalShows);
  const fees = calculateOrderFees(baseAdPrice, 0, feeConfig);

  return {
    durationSeconds: input.durationSeconds,
    bookingPeriod: input.bookingPeriod,
    showMode: input.showMode,
    numberOfScreens: screens,
    showsPerDay,
    days,
    totalShows,
    perShowRate,
    baseAdPrice,
    maxVideoMb: AD_DURATION_MAX_MB[input.durationSeconds],
    fees,
  };
}
