import { supabase } from "@/lib/supabase";

export type SellerOrderItem = {
  id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  seller_amount: number | string | null;
  created_at: string;
  status: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  tracking_number: string | null;
  delivery_provider: string | null;
  order: {
    order_number: string;
    status: string;
    created_at: string;
  } | null;
};

type SellerOrderRpcRow = {
  id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  seller_amount: number | string | null;
  created_at: string;
  status: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  tracking_number: string | null;
  delivery_provider: string | null;
  order_number: string | null;
  order_status: string | null;
  order_created_at: string | null;
};

export async function fetchSellerOrderItems(): Promise<SellerOrderItem[]> {
  // Buyer delivery address and phone are intentionally excluded. Seller order
  // summaries are returned by a narrowly scoped SECURITY DEFINER RPC.
  const { data, error } = await supabase.rpc(
    "seller_get_order_items_with_order_summary"
  );

  if (error) throw error;

  const rows = (data ?? []) as SellerOrderRpcRow[];\n\n  return rows.map((row: SellerOrderRpcRow) => ({
    id: row.id,
    order_id: row.order_id,
    product_name: row.product_name,
    quantity: row.quantity,
    seller_amount: row.seller_amount,
    created_at: row.created_at,
    status: row.status,
    shipped_at: row.shipped_at,
    delivered_at: row.delivered_at,
    tracking_number: row.tracking_number,
    delivery_provider: row.delivery_provider,
    order: {
      order_number: row.order_number,
      status: row.order_status,
      created_at: row.order_created_at,
    },
  })) as SellerOrderItem[];
}

export const SELLER_PAID_ORDER_STATUSES = new Set([
  "paid",
  "processing",
  "shipped",
  "delivered",
]);

export function isSellerSaleItem(item: Pick<SellerOrderItem, "status" | "order">) {
  return SELLER_PAID_ORDER_STATUSES.has(item.order?.status ?? "") &&
    !["cancelled", "expired", "refunded"].includes((item.status ?? "").toLowerCase());
}

export function sellerMoney(value: number) {
  return new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function sellerOrderStatusLabel(value: string | null | undefined) {
  const labels: Record<string, string> = {
    pending: "Inasubiri malipo",
    paid: "Imelipwa",
    processing: "Inaandaliwa",
    shipped: "Imesafirishwa",
    delivered: "Imepokelewa",
    cancelled: "Imefutwa",
    expired: "Muda wa malipo umeisha",
    refunded: "Imerejeshwa",
  };
  const key = (value ?? "").toLowerCase();
  return labels[key] ?? (value || "Haijulikani");
}
