import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

type ToolResult = {
  ok: boolean;
  data?: unknown;
  error?: string;
};

const PAGE_ROUTES: Record<string, string> = {
  home: "/",
  products: "/shop",
  cart: "/cart",
  orders: "/orders",
  account: "/account",
  addresses: "/account/addresses",
  payments: "/account/payments",
  notifications: "/account/notifications",
  seller_center: "/seller",
  seller_products: "/seller/products",
  seller_orders: "/seller/orders",
  seller_services: "/seller/services",
  customer_care: "/account/support",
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
    if (typeof page !== "string" || !Object.hasOwn(PAGE_ROUTES, page)) {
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

    // Use the database-owned search RPC: it applies visibility rules and the
    // authoritative customer price (including active offers and commission).
    // This also avoids interpolating untrusted text into PostgREST .or() syntax.
    const { data, error } = await supabase.rpc("search_selbu_marketplace_products_v2", {
      p_category: category || null,
      p_search: query || null,
      p_min_customer_price: null,
      p_max_customer_price: null,
      p_sort: "newest",
      p_offset: 0,
      p_limit: 8,
    });

    if (error) return { ok: false, error: "Product search could not be verified." };

    return {
      ok: true,
      data: (data ?? []).map((item: { id: number; name: string; description: string | null; category: string | null; stock: number; quantity_unit: string | null; customer_price: number | string | null; original_customer_price: number | string | null }) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        stock: item.stock,
        unit: item.quantity_unit,
        customer_price: item.customer_price == null ? null : Number(item.customer_price),
        original_customer_price: item.original_customer_price == null
          ? null
          : Number(item.original_customer_price),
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
