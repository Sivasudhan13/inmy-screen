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
}

const round2 = (value: number): number => Number(value.toFixed(2));

/**
 * Computes internal and customer-facing fee breakdown from net food price.
 *
 * Fee structure (for ₹100.00 food price example):
 * - Transaction Fee (7%): ₹7.00
 * - Platform Fee (1%): ₹1.00
 * - Infrastructure Fee (fixed): ₹6.00
 * - Application Fee (1%): ₹1.00 (+ 18% GST = ₹0.18 -> ₹1.18)
 * - Convenience Fee = Transaction + Platform + Infrastructure + Application = ₹15.00
 * - Total GST (18% on Convenience Fee) = ₹2.70
 * - Customer GST = Convenience Fee GST (₹2.70) + Application Fee GST (₹0.18) = ₹2.88 (+ any item-level tax)
 * - Total Payable = Food Price + Convenience Fee + Customer GST = ₹117.88
 */
export function calculateOrderFees(netFoodPrice: number, itemTaxAmount = 0): OrderFeeBreakdown {
  const foodPrice = round2(Math.max(0, netFoodPrice));
  const itemTax = round2(Math.max(0, itemTaxAmount));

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
    };
  }

  const transactionFee = round2(foodPrice * 0.07);
  const platformFee = round2(foodPrice * 0.01);
  const infrastructureFee = 6;
  const applicationFee = round2(foodPrice * 0.01);
  const applicationFeeGst = round2(applicationFee * 0.18);
  const applicationFeeWithGst = round2(applicationFee + applicationFeeGst);

  const convenienceFee = round2(transactionFee + platformFee + infrastructureFee + applicationFee);
  const convenienceFeeGst = round2(convenienceFee * 0.18);
  const gstAmount = round2(convenienceFeeGst + applicationFeeGst);
  const totalTaxAmount = round2(itemTax + gstAmount);
  const totalAmount = round2(foodPrice + itemTax + convenienceFee + gstAmount);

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
  };
}

/**
 * Returns the total platform/convenience/GST deduction for an order.
 * Supports both new orders (with convenienceFee + gstAmount) and legacy ₹1 platformFee orders.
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
