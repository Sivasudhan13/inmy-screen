export interface FeeConfig {
  transactionFeePercent: number;    // Payment Gateway Recovery %
  platformFeePercent: number;       // Platform Fee %
  platformFeeMinimum: number;       // Platform Fee minimum floor (₹)
  infrastructureFeeFixed: number;   // Infrastructure Fee fixed (₹)
  applicationFeePercent: number;    // Application Fee % (0 = disabled; kept for Ads backward-compat)
  gstPercent: number;               // GST % applied on convenience fee
}

export const DEFAULT_FEE_CONFIG: FeeConfig = {
  transactionFeePercent: 7,
  platformFeePercent: 1,
  platformFeeMinimum: 2,
  infrastructureFeeFixed: 3.5,
  applicationFeePercent: 0,   // disabled for Food Orders; Ads pass their own config
  gstPercent: 18,
};

export interface OrderFeeBreakdown {
  foodPrice: number;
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
  appliedConfig?: FeeConfig;
}

const round2 = (value: number): number => Number(value.toFixed(2));

/**
 * Computes the customer-facing fee breakdown from net food price.
 *
 * Fee structure (₹100 example):
 * - Payment Gateway Recovery (7%): ₹7.00
 * - Platform Fee (1%, min ₹2):     ₹2.00
 * - Infrastructure Fee (fixed):    ₹3.50
 * - Application Fee (0% default):  ₹0.00  — disabled for Food Orders
 * - Convenience Fee = sum of above = ₹12.50
 * - GST (18% on Convenience Fee):  ₹2.25
 * - Total = Food Price + Convenience Fee + GST = ₹114.75
 */
export function calculateOrderFees(
  netFoodPrice: number,
  itemTaxAmount = 0,
  feeConfig: Partial<FeeConfig> = {}
): OrderFeeBreakdown {
  const cfg: FeeConfig = {
    transactionFeePercent:  feeConfig.transactionFeePercent  ?? DEFAULT_FEE_CONFIG.transactionFeePercent,
    platformFeePercent:     feeConfig.platformFeePercent     ?? DEFAULT_FEE_CONFIG.platformFeePercent,
    platformFeeMinimum:     feeConfig.platformFeeMinimum     ?? DEFAULT_FEE_CONFIG.platformFeeMinimum,
    infrastructureFeeFixed: feeConfig.infrastructureFeeFixed ?? DEFAULT_FEE_CONFIG.infrastructureFeeFixed,
    applicationFeePercent:  feeConfig.applicationFeePercent  ?? DEFAULT_FEE_CONFIG.applicationFeePercent,
    gstPercent:             feeConfig.gstPercent             ?? DEFAULT_FEE_CONFIG.gstPercent,
  };

  const foodPrice = round2(Math.max(0, netFoodPrice));
  const itemTax   = round2(Math.max(0, itemTaxAmount));

  if (foodPrice <= 0) {
    return {
      foodPrice: 0,
      transactionFee: 0,
      platformFee: 0,
      infrastructureFee: 0,
      applicationFee: 0,
      applicationFeeGst: 0,
      applicationFeeWithGst: 0,
      convenienceFee: 0,
      convenienceFeeGst: 0,
      gstAmount: 0,
      totalTaxAmount: 0,
      totalAmount: 0,
      appliedConfig: cfg,
    };
  }

  const gstRate       = Math.max(0, cfg.gstPercent) / 100;
  const transactionFee  = round2(foodPrice * (Math.max(0, cfg.transactionFeePercent) / 100));
  const rawPlatformFee  = round2(foodPrice * (Math.max(0, cfg.platformFeePercent) / 100));
  const platformFee     = round2(Math.max(rawPlatformFee, Math.max(0, cfg.platformFeeMinimum)));
  const infrastructureFee = round2(Math.max(0, cfg.infrastructureFeeFixed));
  const applicationFee  = round2(foodPrice * (Math.max(0, cfg.applicationFeePercent) / 100));
  const applicationFeeGst     = round2(applicationFee * gstRate);
  const applicationFeeWithGst = round2(applicationFee + applicationFeeGst);

  const convenienceFee    = round2(transactionFee + platformFee + infrastructureFee + applicationFee);
  const convenienceFeeGst = round2(convenienceFee * gstRate);
  const gstAmount         = round2(convenienceFeeGst + applicationFeeGst);
  const totalTaxAmount    = round2(itemTax + gstAmount);
  const totalAmount       = round2(foodPrice + itemTax + convenienceFee + gstAmount);

  return {
    foodPrice,
    transactionFee,
    platformFee,
    infrastructureFee,
    applicationFee,
    applicationFeeGst,
    applicationFeeWithGst,
    convenienceFee,
    convenienceFeeGst,
    gstAmount,
    totalTaxAmount,
    totalAmount,
    appliedConfig: cfg,
  };
}

/**
 * Returns the total platform/convenience/GST deduction for an order.
 * Supports both new orders (convenienceFee + gstAmount) and legacy ₹1 platformFee orders.
 */
export function getOrderFeeDeduction(
  order: { convenienceFee?: number; gstAmount?: number; platformFee?: number },
  fallbackPlatformFee = 1
): number {
  if ((order.convenienceFee ?? 0) > 0) {
    return round2((order.convenienceFee ?? 0) + (order.gstAmount ?? 0));
  }
  return round2(order.platformFee ?? fallbackPlatformFee);
}
