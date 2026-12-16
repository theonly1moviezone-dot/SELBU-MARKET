"use client";

import { useEffect, useState, type FormEvent } from "react";

export default function OrderConfirmationPinManager() {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pinStatus, setPinStatus] = useState<{ is_set: boolean; is_expired: boolean; is_locked: boolean; expires_at?: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/orders/delivery-confirmation", { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => { const result = await response.json(); if (!response.ok || !result.success) throw new Error("status unavailable"); if (active) setPinStatus(result.status); })
      .catch(() => { if (active) setPinStatus(null); });
    return () => { active = false; };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!/^\d{6}$/.test(newPin) || !/^\d{6}$/.test(confirmPin)) {
      setError("PIN mpya na uthibitisho lazima viwe na tarakimu sita.");
      return;
    }
    if (newPin !== confirmPin) {
      setError("PIN mpya na uthibitisho havifanani.");
      return;
    }
    if (currentPin && !/^\d{6}$/.test(currentPin)) {
      setError("PIN ya sasa lazima iwe na tarakimu sita.");
      return;
    }
    if (currentPin && currentPin === newPin) {
      setError("PIN mpya lazima iwe tofauti na PIN ya sasa.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/orders/delivery-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        credentials: "same-origin",
        body: JSON.stringify({ action: "set_pin", pin: newPin, currentPin: currentPin || null }),
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) {
        throw new Error(result?.error || "Imeshindikana kuhifadhi PIN.");
      }
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      setPinStatus({ is_set: true, is_expired: false, is_locked: false });
      setNotice("PIN ya uthibitisho imehifadhiwa. Itumie wewe mwenyewe unapopokea bidhaa.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kuhifadhi PIN.");
    } finally {
      setBusy(false);
    }
  }

  const field = "mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm tracking-[0.25em] outline-none focus:border-[#e79508]";
  return (
    <section className="rounded-2xl border border-[#eee5d8] bg-white p-5 sm:p-6">
      <div className="mb-4">
        <p className="text-xs font-black tracking-widest text-[#bd7900]">ORDER SECURITY</p>
        <h2 className="mt-1 text-lg font-black text-[#292622]">PIN ya kuthibitisha kupokea oda</h2>
        <p className="mt-2 text-sm leading-6 text-[#777168]">
          Tengeneza PIN tofauti na nenosiri la kuingia SELBU. PIN inahifadhiwa kama hash salama na haitawahi kuonyeshwa kwa seller au msafirishaji.
        </p>
      </div>
      <div className="mb-4 rounded-xl bg-[#fffaf0] px-3 py-2 text-xs text-[#76500c]">
        {pinStatus === null ? "Hali ya PIN haipatikani kwa sasa." : !pinStatus.is_set ? "Hali: Bado hujaweka PIN." : pinStatus.is_locked ? "Hali: Imefungwa kwa muda baada ya majaribio mengi." : pinStatus.is_expired ? "Hali: PIN imeisha muda wake." : "Hali: PIN imewekwa salama."}
        {pinStatus?.expires_at && <span> · Inaisha: {new Date(pinStatus.expires_at).toLocaleDateString("sw-TZ")}</span>}
      </div>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-sm font-bold text-[#514b43]">
          PIN ya sasa (ikiwa tayari uliweka PIN)
          <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} pattern="[0-9]{6}" value={currentPin} required={pinStatus?.is_set === true}
            onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
            className={field} placeholder="••••••" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-bold text-[#514b43]">
            PIN mpya
            <input required type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} pattern="[0-9]{6}" value={newPin}
              onChange={(event) => setNewPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className={field} placeholder="Tarakimu 6" />
          </label>
          <label className="block text-sm font-bold text-[#514b43]">
            Thibitisha PIN mpya
            <input required type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} pattern="[0-9]{6}" value={confirmPin}
              onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className={field} placeholder="Rudia PIN" />
          </label>
        </div>
        <p className="text-xs leading-5 text-[#8b8174]">
          Kwa mara ya kwanza acha sehemu ya PIN ya sasa wazi. Ukibadilisha PIN iliyopo, ingiza PIN yako ya sasa. Usimpe mtu PIN hii.
        </p>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
        <button type="submit" disabled={busy} className="rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? "Inahifadhi..." : "Hifadhi PIN ya oda"}
        </button>
      </form>
    </section>
  );
}
