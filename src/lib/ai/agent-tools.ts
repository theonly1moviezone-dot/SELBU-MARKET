import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

type ToolResult = {
  ok: boolean;
  data?: unknown;
  error?: string;
};

const PAGE_ROUTES: Record<string, string> = {
  home: "/",
  products: "/products",
  cart: "/cart",
  orders: "/orders",
  account: "/account",
  addresses: "/account/addresses",
  payments: "/account/payments",
  notifications: "/notifications",
  seller_center: "/seller",
  seller_products: "/seller/products",
  seller_orders: "/seller/orders",
  seller_services: "/seller/services",
  customer_care: "/customer-care",
};

function parseObject(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid tool arguments");
  }
  return parsed as Record<string, unknown>;
}

/**
 * Executes only explicitly allowlisted, read-only SELBU tools.
 * Every private query is scoped to the authenticated user on the server.
 */
export async function executeSelbuAgentTool(
  name: string,
  rawArguments: string,
  supabase: SupabaseClient,
  userId: string | null,
  sellerApproved: boolean,
): Promise<ToolResult> {
  let args: Record<string, unknown>;
  try {
    args = parseObject(rawArguments || "{}");
  } catch {
    return { ok: false, error: "Invalid tool arguments." };
  }

  if (name === "open_selbu_page") {
    const page = args.page;
    if (typeof page !== "string" || !(page in PAGE_ROUTES)) {
      return { ok: false, error: "Page is not in the approved navigation list." };
    }
    const sellerPages = ["seller_center", "seller_products", "seller_orders", "seller_services"];
    if (sellerPages.includes(page) && !sellerApproved) {
      return { ok: false, error: "Seller approval is required for this page." };
    }
    return { ok: true, data: { route: PAGE_ROUTES[page], page } };
  }

  if (name === "search_selbu_products") {
    const query = typeof args.query === "string" ? args.query.trim().slice(0, 80) : "";
    const category = typeof args.category === "string" ? args.category.trim().slice(0, 80) : "";
    if (query.length < 2 && !category) {
      return { ok: false, error: "Provide a product name or category." };
    }

    let request = supabase
      .from("products")
      .select("id,name,description,category,stock,quantity_unit")
      .eq("is_active", true)
      .eq("status", "active")
      .eq("moderation_status", "approved")
      .gt("stock", 0)
      .is("archived_at", null);

    const filters: string[] = [];
    if (query.length >= 2) {
      const safeQuery = query.replace(/[,%()]/g, " ").trim();
      if (safeQuery) {
        filters.push(`name.ilike.%${safeQuery}%`, `description.ilike.%${safeQuery}%`);
      }
    }
    if (category) filters.push(`category.ilike.%${category.replace(/[,%()]/g, " ")}%`);
    if (filters.length) request = request.or(filters.join(","));

    const { data, error } = await request.order("created_at", { ascending: false }).limit(8);
    if (error) return { ok: false, error: "Product search could not be verified." };

    const ids = (data ?? []).map((item) => item.id);
    const { data: prices, error: priceError } = ids.length
      ? await supabase.rpc("get_selbu_product_customer_prices", { p_product_ids: ids })
      : { data: [], error: null };
    if (priceError) return { ok: false, error: "Current customer prices could not be verified." };

    const priceMap = new Map<number, number>();
    for (const row of prices ?? []) priceMap.set(Number(row.product_id), Number(row.customer_price));

    return {
      ok: true,
      data: (data ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        stock: item.stock,
        unit: item.quantity_unit,
        customer_price: priceMap.get(Number(item.id)) ?? null,
      })),
    };
  }

  if (name === "get_my_orders") {
    if (!userId) return { ok: false, error: "Sign in is required to view personal orders." };
    const { data: orders, error } = await supabase
      .from("orders")
      .select("id,order_number,status,total_amount,created_at")
      .eq("buyer_id", userId)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return { ok: false, error: "Your orders could not be retrieved." };
    return { ok: true, data: orders ?? [] };
  }

  return { ok: false, error: "This tool is not available." };
}

export const SELBU_AGENT_TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "search_selbu_products",
      description: "Search currently active, approved, in-stock SELBU products and verified customer prices. Use when the user asks to find, browse, compare or check product availability.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Product name or search phrase." },
          category: { type: "string", description: "Optional product category." },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_orders",
      description: "Retrieve the signed-in user's own buyer orders. Use when the user asks about their orders or order status.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "open_selbu_page",
      description: "Resolve an approved internal SELBU page route when the user asks to open, visit or navigate to a page. This does not perform a transaction.",
      parameters: {
        type: "object",
        properties: {
          page: {
            type: "string",
            enum: Object.keys(PAGE_ROUTES),
            description: "The approved SELBU page identifier.",
          },
        },
        required: ["page"],
        additionalProperties: false,
      },
    },
  },
];
