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

export async function fetchSellerOrderItems(sellerId: string): Promise<SellerOrderItem[]> {
  const { data, error } = await supabase
    .from("order_items")
    .select(`
      id,
      order_id,
      product_name,
      quantity,
      seller_amount,
      created_at,
      status,
      shipped_at,
      delivered_at,
      tracking_number,
      delivery_provider,
      order:orders (
        order_number,
        status,
        created_at
      )
    `)
    .eq("seller_id", sellerId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as SellerOrderItem[];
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
