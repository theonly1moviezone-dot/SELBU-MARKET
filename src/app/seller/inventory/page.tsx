"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type InventoryMovement = {
  id: string;
  product_id: number | null;
  product_name: string;
  movement_type: string;
  quantity_change: number;
  stock_before: number;
  stock_after: number;
  created_at: string;
};

const movementLabels: Record<string, string> = {
  initial_stock: "Stock ya mwanzo",
  stock_increase: "Stock imeongezwa",
  stock_decrease: "Stock imepungua",
  product_archived: "Bidhaa imehifadhiwa kwenye kumbukumbu",
};

export default function SellerInventoryPage() {
  const router = useRouter();
  const [rows, setRows] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        router.replace("/login");
        return;
      }

      const { data, error: queryError } = await supabase
        .from("product_inventory_movements")
        .select("id, product_id, product_name, movement_type, quantity_change, stock_before, stock_after, created_at")
        .eq("seller_id", authData.user.id)
        .order("created_at", { ascending: false })
        .limit(200);

      if (!active) return;
      if (queryError) setError(queryError.message);
      else setRows((data ?? []) as InventoryMovement[]);
      setLoading(false);
    }

    void load();
    return () => { active = false; };
  }, [router]);

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/seller/products" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi kwenye bidhaa</Link>
        <header className="my-7">
          <p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p>
          <h1 className="mt-2 text-3xl font-black">Historia ya Stock</h1>
          <p className="mt-2 text-sm text-[#777168]">Rekodi za mabadiliko ya stock ya bidhaa zako, zikihusisha kuongeza, kupungua na ku-archive.</p>
        </header>

        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Imeshindikana kupakia historia: {error}</div>}

        <section className="overflow-hidden rounded-2xl border border-[#e9e1d4] bg-white">
          {loading ? (
            <p className="p-10 text-center text-sm text-[#777168]">Inapakia historia ya stock...</p>
          ) : rows.length === 0 ? (
            <div className="p-10 text-center">
              <h2 className="font-black">Hakuna historia ya stock bado</h2>
              <p className="mt-2 text-sm text-[#777168]">Mabadiliko mapya ya stock yatarekodiwa hapa baada ya migration kutekelezwa.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-[#faf7f2] text-[#746b61]">
                  <tr>
                    <th className="p-4">Tarehe</th>
                    <th className="p-4">Bidhaa</th>
                    <th className="p-4">Tukio</th>
                    <th className="p-4">Mabadiliko</th>
                    <th className="p-4">Stock kabla</th>
                    <th className="p-4">Stock baada</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-t border-[#f1ebe2]">
                      <td className="whitespace-nowrap p-4 text-[#777168]">{new Date(row.created_at).toLocaleString("sw-TZ")}</td>
                      <td className="p-4 font-semibold">{row.product_name}</td>
                      <td className="p-4">{movementLabels[row.movement_type] ?? row.movement_type}</td>
                      <td className={`p-4 font-black ${row.quantity_change > 0 ? "text-green-700" : row.quantity_change < 0 ? "text-red-700" : "text-[#777168]"}`}>{row.quantity_change > 0 ? "+" : ""}{row.quantity_change}</td>
                      <td className="p-4">{row.stock_before}</td>
                      <td className="p-4 font-bold">{row.stock_after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
