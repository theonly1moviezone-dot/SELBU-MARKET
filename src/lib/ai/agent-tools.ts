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

function asText(value: unknown, max = 80): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Read-only tools for public marketplace discovery and the current user's own
 * records. Private queries always carry an explicit user_id filter and rely on
 * Supabase RLS as a second authorization boundary.
 */
export async function executeSelbuAgentTool(
  name: string,
  rawArguments: string,
  supabase: SupabaseClient,
  userId: string | null,
  sellerApproved: boolean,
  buyerEnabled: boolean,
): Promise<ToolResult> {
  let args: Record<string, unknown>;
  try {
    args = parseObject(rawArguments || "{}");
  } catch {
    return { ok: false, error: "Invalid tool arguments." };
  }

  if (name === "open_selbu_page") {
    const page = asText(args.page, 50);
    if (!Object.hasOwn(PAGE_ROUTES, page)) {
      return { ok: false, error: "Page is not in the approved navigation list." };
    }
    const sellerPages = ["seller_center", "seller_products", "seller_orders", "seller_services"];
    if (sellerPages.includes(page) && !sellerApproved) {
      return { ok: false, error: "Seller approval is required for this page." };
    }
    const buyerPages = ["orders", "addresses", "payments"];
    if (buyerPages.includes(page) && !buyerEnabled) {
      return { ok: false, error: "Activate Buyer functionality to open this page." };
    }
    return { ok: true, data: { route: PAGE_ROUTES[page], page } };
  }

  if (name === "search_selbu_products") {
    const query = asText(args.query);
    const category = asText(args.category);
    if (query.length < 2 && !category) {
      return { ok: false, error: "Provide a product name or category." };
    }

    // IMPORTANT: this is the RPC name actually created by migration
    // 20261205100000_customer_pricing_search_rpcs.sql (no "_v2" suffix).
    const { data, error } = await supabase.rpc("search_selbu_marketplace_products", {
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
      data: (data ?? []).map((item: {
        id: number;
        name: string;
        description: string | null;
        category: string | null;
        stock: number;
        customer_price: number | string | null;
        original_customer_price: number | string | null;
        total_count?: number;
      }) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        stock: item.stock,
        customer_price: item.customer_price == null ? null : Number(item.customer_price),
        original_customer_price: item.original_customer_price == null
          ? null
          : Number(item.original_customer_price),
        total_count: item.total_count ?? null,
      })),
    };
  }

  if (!userId && name !== "search_selbu_products") {
    return { ok: false, error: "Sign in is required to view personal account information." };
  }

  const buyerOnlyTools = ["get_my_cart", "get_my_orders", "get_my_payments", "get_my_addresses", "get_my_service_bookings"];
  if (buyerOnlyTools.includes(name) && !buyerEnabled) {
    return { ok: false, error: "Activate Buyer functionality to access buyer account records." };
  }

  if (name === "get_my_cart") {
    const { data: rows, error: cartError } = await supabase
      .from("user_cart_items")
      .select("product_id,quantity,updated_at")
      .eq("user_id", userId!)
      .order("updated_at", { ascending: false });
    if (cartError) return { ok: false, error: "Your account cart could not be retrieved." };
    if (!rows?.length) return { ok: true, data: { items: [], distinct_product_count: 0, item_count: 0, subtotal: 0, currency: "TZS" } };

    const ids = rows.map((row: { product_id: number }) => Number(row.product_id));
    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("id,name,category,stock,quantity_unit,is_active,status,moderation_status,archived_at")
      .in("id", ids);
    if (productsError) return { ok: false, error: "Cart product details could not be verified." };

    const productMap = new Map((products ?? []).map((product: {
      id: number; name: string; category: string | null; stock: number | null;
      quantity_unit: string | null; is_active: boolean; status: string;
      moderation_status: string; archived_at: string | null;
    }) => [Number(product.id), product] as const));
    const availableIds = (products ?? []).filter((product: {
      id: number; is_active: boolean; status: string; moderation_status: string;
      stock: number | null; archived_at: string | null;
    }) => product.is_active && product.status === "active" &&
      product.moderation_status === "approved" && (product.stock ?? 0) > 0 &&
      product.archived_at === null).map((product: { id: number }) => Number(product.id));

    const prices = new Map<number, number>();
    for (let offset = 0; offset < availableIds.length; offset += 30) {
      const { data: priceRows, error: priceError } = await supabase.rpc(
        "get_selbu_product_customer_prices",
        { p_product_ids: availableIds.slice(offset, offset + 30) }
      );
      if (priceError) return { ok: false, error: "Current cart prices could not be verified." };
      for (const row of priceRows ?? []) prices.set(Number(row.product_id), Number(row.customer_price));
    }

    const items = rows.map((row: { product_id: number; quantity: number; updated_at: string }) => {
      const product = productMap.get(Number(row.product_id));
      const price = prices.get(Number(row.product_id));
      const available = Boolean(product && product.is_active && product.status === "active" &&
        product.moderation_status === "approved" && (product.stock ?? 0) > 0 &&
        product.archived_at === null && price !== undefined);
      return {
        product_id: Number(row.product_id),
        name: product?.name ?? null,
        category: product?.category ?? null,
        quantity: Number(row.quantity),
        quantity_unit: product?.quantity_unit ?? "piece",
        customer_price: available ? price : null,
        customer_line_total: available ? Math.round(price! * Number(row.quantity) * 100) / 100 : null,
        current_stock: product?.stock ?? 0,
        availability: available ? "available" : "unavailable_or_price_unverified",
        updated_at: row.updated_at,
      };
    });
    const subtotal = items.reduce((sum: number, item: { customer_line_total: number | null }) =>
      sum + (item.customer_line_total ?? 0), 0);
    return {
      ok: true,
      data: {
        items,
        distinct_product_count: items.length,
        item_count: items.reduce((sum: number, item: { quantity: number }) => sum + item.quantity, 0),
        subtotal: Math.round(subtotal * 100) / 100,
        currency: "TZS",
        note: "Subtotal includes only currently available items with verified customer prices. Cart contents are not an order or stock reservation.",
      },
    };
  }

  if (name === "get_my_orders") {
    const { data: orders, error } = await supabase
      .from("orders")
      .select("id,order_number,status,total_amount,created_at")
      .eq("buyer_id", userId!)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return { ok: false, error: "Your orders could not be retrieved." };

    const orderIds = (orders ?? []).map((order: { id: number }) => order.id);
    if (orderIds.length === 0) return { ok: true, data: { orders: [], items: [] } };

    const { data: items, error: itemsError } = await supabase
      .from("order_items")
      .select("id,order_id,product_name,quantity,gross_amount,status,tracking_number,delivery_provider,shipped_at,delivered_at")
      .in("order_id", orderIds);

    return {
      ok: true,
      data: {
        orders: orders ?? [],
        items: itemsError ? null : items ?? [],
        items_error: itemsError ? "Order item details could not be retrieved." : null,
      },
    };
  }

  if (name === "get_my_notifications") {
    const { data, error } = await supabase
      .from("notifications")
      .select("title,message,type,is_read,created_at")
      .eq("user_id", userId!)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return { ok: false, error: "Your notifications could not be retrieved." };
    return { ok: true, data: data ?? [] };
  }

  if (name === "get_my_payments") {
    const [receipts, refunds, cancellations, wallet, walletTransactions] = await Promise.all([
      supabase.from("marketplace_payment_receipts")
        .select("receipt_number,order_number,provider_name,payment_method,amount_paid,currency,paid_at")
        .eq("buyer_id", userId!).order("paid_at", { ascending: false }).limit(10),
      supabase.from("marketplace_refund_transactions")
        .select("order_id,amount,currency,refund_status,verified_at,created_at")
        .eq("buyer_id", userId!).order("created_at", { ascending: false }).limit(10),
      supabase.from("order_cancellation_requests")
        .select("request_reference,order_id,reason_code,request_status,decision_reason,created_at,updated_at")
        .eq("buyer_id", userId!).order("created_at", { ascending: false }).limit(10),
      supabase.from("selbu_wallet_accounts")
        .select("balance,currency,updated_at")
        .eq("user_id", userId!).maybeSingle(),
      supabase.from("selbu_wallet_transactions")
        .select("amount,currency,balance_after,description,created_at")
        .eq("user_id", userId!).order("created_at", { ascending: false }).limit(10),
    ]);
    return {
      ok: true,
      data: {
        receipts: receipts.error ? null : receipts.data ?? [],
        refunds: refunds.error ? null : refunds.data ?? [],
        cancellations: cancellations.error ? null : cancellations.data ?? [],
        wallet: wallet.error ? null : wallet.data ?? null,
        wallet_transactions: walletTransactions.error ? null : walletTransactions.data ?? [],
        retrieval_errors: [
          receipts.error ? "Payment receipts unavailable." : null,
          refunds.error ? "Refund records unavailable." : null,
          cancellations.error ? "Cancellation requests unavailable." : null,
          wallet.error ? "Wallet balance unavailable." : null,
          walletTransactions.error ? "Wallet transaction history unavailable." : null,
        ].filter(Boolean),
      },
    };
  }

  if (name === "get_my_service_bookings") {
    const { data, error } = await supabase
      .from("service_bookings")
      .select("id,service_id,provider_id,scheduled_at,status,payment_status,service_price_snapshot,advance_amount_snapshot,paid_at,buyer_received_at,created_at")
      .eq("buyer_id", userId!)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) return { ok: false, error: "Your service booking history could not be retrieved." };
    return { ok: true, data: data ?? [] };
  }

  if (name === "get_my_addresses") {
    const { data, error } = await supabase
      .from("customer_addresses")
      .select("label,country,region,district,ward,street,house_number,delivery_instructions,is_default")
      .eq("user_id", userId!)
      .order("is_default", { ascending: false })
      .limit(5);
    if (error) return { ok: false, error: "Your saved addresses could not be retrieved." };
    return { ok: true, data: data ?? [] };
  }

  if (name === "get_my_support_requests") {
    const { data, error } = await supabase
      .from("customer_support_requests")
      .select("reference_number,category,order_number,subject,status,created_at,updated_at")
      .eq("user_id", userId!)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return { ok: false, error: "Your support requests could not be retrieved." };
    return { ok: true, data: data ?? [] };
  }

  if (name === "get_my_seller_commission_summary") {
    if (!sellerApproved) return { ok: false, error: "An approved seller account is required." };
    const { data, error } = await supabase.rpc("get_my_seller_commission_summary_v1");
    if (error) return { ok: false, error: "Your seller commission summary could not be retrieved." };
    return {
      ok: true,
      data: {
        summary: data,
        note: "Commission totals include only rows recorded in seller_payout_eligibility. They do not include unsettled or pending orders and are not proof that a payout was transferred.",
      },
    };
  }

  if (name === "get_my_seller_overview") {
    if (!sellerApproved) return { ok: false, error: "An approved seller account is required." };
    const [products, sales, payouts, subscription, services, bookings, commissionSummary] = await Promise.all([
      supabase.from("products")
        .select("id,name,category,price,stock,status,is_active,moderation_status,created_at")
        .eq("seller_id", userId!).order("created_at", { ascending: false }).limit(25),
      supabase.from("order_items")
        .select("product_name,quantity,seller_amount,status,created_at,delivered_at")
        .eq("seller_id", userId!).order("created_at", { ascending: false }).limit(50),
      supabase.from("seller_payout_eligibility")
        .select("gross_amount,commission_amount,net_amount,eligibility_status,hold_reason,evaluated_at,created_at")
        .eq("seller_id", userId!).order("created_at", { ascending: false }).limit(25),
      supabase.from("premium_subscriptions")
        .select("status,amount,currency,billing_period_days,starts_at,expires_at,auto_renew")
        .eq("seller_id", userId!).maybeSingle(),
      supabase.from("marketplace_services")
        .select("id,title,service_category,description,location,price,advance_amount,duration_minutes,status,is_active,created_at")
        .eq("provider_id", userId!).order("created_at", { ascending: false }).limit(25),
      supabase.from("service_bookings")
        .select("id,service_id,scheduled_at,status,payment_status,service_price_snapshot,advance_amount_snapshot,paid_at,buyer_received_at,created_at")
        .eq("provider_id", userId!).order("created_at", { ascending: false }).limit(25),
      supabase.rpc("get_my_seller_commission_summary_v1"),
    ]);

    const section = (result: { data: unknown; error: { message: string } | null }) => ({
      data: result.error ? null : result.data,
      error: result.error ? "This seller data could not be retrieved." : null,
    });
    return {
      ok: true,
      data: {
        products: section(products),
        sales: section(sales),
        payout_eligibility: section(payouts),
        commission_summary: section({ data: commissionSummary.data, error: commissionSummary.error }),
        premium_subscription: section(subscription),
        services: section(services),
        provider_bookings: section(bookings),
        note: "Commission totals include only rows recorded in seller_payout_eligibility. They do not include unsettled or pending orders and are not proof that a payout was transferred.",
      },
    };
  }

  return { ok: false, error: "This tool is not available." };
}

const emptyParameters = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

export const SELBU_AGENT_TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "search_selbu_products",
      description: "Search live, active, approved and in-stock SELBU products with verified customer prices. Use whenever the user asks to find, browse, compare or check product availability.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Product name or search phrase; optional when category is supplied." },
          category: { type: "string", description: "Exact product category, optional." },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_cart",
      description: "Read the signed-in user's persistent SELBU account cart from the database, including actual products, quantities, currently verified customer prices, availability and subtotal. Use whenever the user asks about their cart, basket, cart item count or cart total. Never use browser-submitted cart data.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_orders",
      description: "Retrieve the signed-in user's own buyer orders and their line-item delivery statuses. Use for order, tracking and delivery questions.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_notifications",
      description: "Retrieve only the signed-in user's own notifications. Use only when the user asks about notifications, new alerts or messages received in their account.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_payments",
      description: "Retrieve the signed-in user's own buyer receipts, payment records, refunds, cancellation requests, SELBU wallet balance and wallet transactions. Use for payment, receipt, wallet, refund or cancellation questions.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_service_bookings",
      description: "Retrieve the signed-in buyer's own service bookings, booking status, payment status, scheduled time and provider. Use for questions about a service the buyer booked.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_addresses",
      description: "Retrieve the signed-in user's own saved delivery addresses. Use for questions about their saved address or delivery location. Do not disclose address details unless relevant to the question.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_support_requests",
      description: "Retrieve only the signed-in user's own Customer Care support requests and their statuses.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_seller_commission_summary",
      description: "Retrieve only the signed-in approved seller's recorded commission aggregate. Use for commission total or recorded commission questions. This is not proof of payout transfer.",
      parameters: emptyParameters,
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_my_seller_overview",
      description: "Retrieve the signed-in approved seller's own products, stock, sales, payout eligibility, Premium subscription, service listings and provider bookings. Never use for another seller.",
      parameters: emptyParameters,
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
          page: { type: "string", enum: Object.keys(PAGE_ROUTES), description: "The approved SELBU page identifier." },
        },
        required: ["page"],
        additionalProperties: false,
      },
    },
  },
];
