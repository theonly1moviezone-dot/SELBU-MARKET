export type SelbuToolAccess = {
  privateAccess: boolean;
  buyerEnabled: boolean;
  sellerApproved: boolean;
};

const BUYER_TOOLS = new Set([
  "get_my_cart", "get_my_orders", "get_my_payments", "get_my_addresses",
  "get_my_service_bookings",
]);
const SELLER_TOOLS = new Set([
  "get_my_seller_overview", "get_my_seller_commission_summary",
]);

/** Permissions come only from the server-verified access context. */
export function canUseSelbuTool(name: string, access: SelbuToolAccess): boolean {
  if (name === "search_selbu_products" || name === "open_selbu_page") return true;
  if (!access.privateAccess) return false;
  if (BUYER_TOOLS.has(name)) return access.buyerEnabled;
  if (SELLER_TOOLS.has(name)) return access.sellerApproved;
  return name === "get_my_notifications" || name === "get_my_support_requests";
}
