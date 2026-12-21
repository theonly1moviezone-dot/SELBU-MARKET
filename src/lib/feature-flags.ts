/**
 * Public UI feature switches only. Every switch defaults to OFF.
 * These flags hide/show optional UI; they are NOT authorization controls.
 * Financial and private actions still require trusted server-side checks and RLS.
 */
export const SELBU_FEATURES = Object.freeze({
  orderChat: process.env.NEXT_PUBLIC_SELBU_ORDER_CHAT_ENABLED === "true",
  orderNotifications: process.env.NEXT_PUBLIC_SELBU_ORDER_NOTIFICATIONS_ENABLED === "true",
  customerSellerCalls: process.env.NEXT_PUBLIC_SELBU_CUSTOMER_SELLER_CALLS_ENABLED === "true",
  customerCareDisputes: process.env.NEXT_PUBLIC_SELBU_CUSTOMER_CARE_DISPUTES_ENABLED === "true",
  paymentGateway: process.env.NEXT_PUBLIC_SELBU_PAYMENT_GATEWAY_ENABLED === "true",
  mobileMoneyRefunds: process.env.NEXT_PUBLIC_SELBU_MOBILE_MONEY_REFUNDS_ENABLED === "true",
  sellerPayouts: process.env.NEXT_PUBLIC_SELBU_SELLER_PAYOUTS_ENABLED === "true",
  escrowRelease: process.env.NEXT_PUBLIC_SELBU_ESCROW_RELEASE_ENABLED === "true",
});
export type SelbuFeatureName = keyof typeof SELBU_FEATURES;
export function isSelbuFeatureEnabled(name: SelbuFeatureName): boolean {
  return SELBU_FEATURES[name];
}
