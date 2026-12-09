export interface FeeConfig {
  transactionFeePercent: number;    // Payment Gateway Recovery %
  platformFeePercent: number;       // Platform Fee %
  platformFeeMinimum: number;       // Platform Fee floor (₹)
  infrastructureFeeFixed: number;   // Infrastructure Fee fixed (₹)
  applicationFeePercent: number;    // Application Fee % (0 = disabled)
  gstPercent: number;
}

export const DEFAULT_FEE_CONFIG: FeeConfig = {
  transactionFeePercent: 7,
  platformFeePercent: 1,
  platformFeeMinimum: 2,
  infrastructureFeeFixed: 3.5,
  applicationFeePercent: 0,
  gstPercent: 18,
};

export interface DynamicFeeBreakdown {
  basePrice: number;
  transactionFee: number;
  platformFee: number;
  infrastructureFee: number;
  applicationFee: number;
  applicationFeeGst: number;
  applicationFeeWithGst: number;
  convenienceFee: number;
  convenienceFeeGst: number;
  gstAmount: number;
  totalTaxAmount: number;
  totalAmount: number;
}

const r2 = (n: number): number => Number(n.toFixed(2));

/**
 * Dynamic fee calculation for Food Orders.
 * Payment Gateway Recovery (7%) + Platform Fee (1%, min ₹2) +
 * Infrastructure Fee (₹3.5) + GST (18% on convenience fee).
 * Application Fee is 0 (disabled) for food orders.
 * All rates are configurable via feeConfig.
 */
export function calculateDynamicFees(
  basePriceInput: number,
  itemTaxAmount = 0,
  feeConfig: Partial<FeeConfig> = {}
): DynamicFeeBreakdown {
  const cfg: FeeConfig = {
    transactionFeePercent:  feeConfig.transactionFeePercent  ?? DEFAULT_FEE_CONFIG.transactionFeePercent,
    platformFeePercent:     feeConfig.platformFeePercent     ?? DEFAULT_FEE_CONFIG.platformFeePercent,
    platformFeeMinimum:     feeConfig.platformFeeMinimum     ?? DEFAULT_FEE_CONFIG.platformFeeMinimum,
    infrastructureFeeFixed: feeConfig.infrastructureFeeFixed ?? DEFAULT_FEE_CONFIG.infrastructureFeeFixed,
    applicationFeePercent:  feeConfig.applicationFeePercent  ?? DEFAULT_FEE_CONFIG.applicationFeePercent,
    gstPercent:             feeConfig.gstPercent             ?? DEFAULT_FEE_CONFIG.gstPercent,
  };

  const basePrice = r2(Math.max(0, basePriceInput));
  const itemTax   = r2(Math.max(0, itemTaxAmount));

  if (basePrice <= 0) {
    return {
      basePrice: 0, transactionFee: 0, platformFee: 0, infrastructureFee: 0,
      applicationFee: 0, applicationFeeGst: 0, applicationFeeWithGst: 0,
      convenienceFee: 0, convenienceFeeGst: 0, gstAmount: 0,
      totalTaxAmount: 0, totalAmount: 0,
    };
  }

  const gstRate           = Math.max(0, cfg.gstPercent) / 100;
  const transactionFee    = r2(basePrice * (Math.max(0, cfg.transactionFeePercent) / 100));
  const rawPlatformFee    = r2(basePrice * (Math.max(0, cfg.platformFeePercent) / 100));
  const platformFee       = r2(Math.max(rawPlatformFee, Math.max(0, cfg.platformFeeMinimum)));
  const infrastructureFee = r2(Math.max(0, cfg.infrastructureFeeFixed));
  const applicationFee    = r2(basePrice * (Math.max(0, cfg.applicationFeePercent) / 100));
  const applicationFeeGst     = r2(applicationFee * gstRate);
  const applicationFeeWithGst = r2(applicationFee + applicationFeeGst);

  const convenienceFee    = r2(transactionFee + platformFee + infrastructureFee + applicationFee);
  const convenienceFeeGst = r2(convenienceFee * gstRate);
  const gstAmount         = r2(convenienceFeeGst + applicationFeeGst);
  const totalTaxAmount    = r2(itemTax + gstAmount);
  const totalAmount       = r2(basePrice + itemTax + convenienceFee + gstAmount);

  return {
    basePrice, transactionFee, platformFee, infrastructureFee,
    applicationFee, applicationFeeGst, applicationFeeWithGst,
    convenienceFee, convenienceFeeGst, gstAmount,
    totalTaxAmount, totalAmount,
  };
}
