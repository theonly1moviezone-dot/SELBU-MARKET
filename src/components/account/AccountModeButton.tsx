"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Props = {
  mode: "buyer" | "seller";
  href: string;
  className?: string;
  children: ReactNode;
};

export default function AccountModeButton({ mode, href, className, children }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function switchMode() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { error: modeError } = await supabase.rpc("account_set_active_mode_v1", {
        p_mode: mode,
      });
      if (modeError) {
        setError("Imeshindikana kubadilisha dashboard. Ruhusa za akaunti hazijabadilishwa.");
        setBusy(false);
        return;
      }
      router.push(href);
      router.refresh();
    } catch {
      setError("Muunganisho umekatika. Hakikisha intaneti ipo kisha ujaribu tena.");
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void switchMode()} disabled={busy}
        className={className} aria-busy={busy}>
        {busy ? "Inafungua..." : children}
      </button>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
