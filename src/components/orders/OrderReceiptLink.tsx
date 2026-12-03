"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function OrderReceiptLink({ orderId }: { orderId: string }) {
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data } = await supabase
        .from("marketplace_payment_receipts")
        .select("id")
        .eq("order_id", orderId)
        .maybeSingle();
      if (active) {
        setReceiptId(data?.id ?? null);
        setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [orderId]);

  if (loading) return <span className="text-xs text-[#827b72]">Inakagua risiti...</span>;
  if (!receiptId) return (
    <span className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
      PAYMENT RECEIPT UNAVAILABLE — IT WILL APPEAR AFTER VERIFIED PAYMENT
    </span>
  );
  return (
    <Link href={`/account/payments/receipt/${receiptId}`} className="inline-flex rounded-xl bg-[#292622] px-4 py-2.5 text-sm font-black text-white hover:bg-black">
      VIEW PAYMENT RECEIPT
    </Link>
  );
}
