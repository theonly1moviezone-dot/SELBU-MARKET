const NO_ARGUMENT_TOOLS = new Set([
  "get_my_cart", "get_my_orders", "get_my_notifications", "get_my_payments",
  "get_my_service_bookings", "get_my_addresses", "get_my_support_requests",
  "get_my_seller_commission_summary", "get_my_seller_overview",
]);

/** Validate model-generated arguments independently of the provider schema. */
export function parseToolArguments(name: string, raw: string): Record<string, string> | null {
  if (raw.length > 1024) return null;
  let value: unknown;
  try { value = JSON.parse(raw || "{}"); } catch { return null; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  const allowed = name === "search_selbu_products" ? ["query", "category"]
    : name === "open_selbu_page" ? ["page"]
    : NO_ARGUMENT_TOOLS.has(name) ? [] : null;
  if (!allowed || entries.some(([key, item]) =>
    !allowed.includes(key) || typeof item !== "string" || item.length > 80
  )) return null;
  if (name === "open_selbu_page" && !Object.hasOwn(value, "page")) return null;
  return Object.fromEntries(entries) as Record<string, string>;
}
