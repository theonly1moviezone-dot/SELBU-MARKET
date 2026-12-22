"use client";

import { useEffect, useState, type FormEvent } from "react";
import { validPinConfirmation } from "@/lib/delivery-pin-input";

type Status = { is_set: boolean; is_expired: boolean; is_locked: boolean };
type Providers = { google: boolean; email: boolean };
type Mode = "normal" | "recover" | "email_code" | "verified";

export default function OrderConfirmationPinManager() {
  const [status, setStatus] = useState<Status | null>(null);
  const [providers, setProviders] = useState<Providers>({ google: false, email: false });
  const [available, setAvailable] = useState(false);
  const [mode, setMode] = useState<Mode>("normal");
  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/account/delivery-pin", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error();
        if (active) {
          const url = new URL(window.location.href);
          const reset = url.searchParams.get("pinReset");
          if (reset) {
            url.searchParams.delete("pinReset");
            window.history.replaceState(null, "", url);
            if (reset === "verified") setMode("verified");
            else setError("Uthibitisho wa Google haukufanikiwa.");
          }
          setStatus(result.status);
          setProviders(result.providers);
          setAvailable(result.verificationAvailable === true);
        }
      })
      .catch(() => { if (active) setError("Hali ya PIN haipatikani kwa sasa."); });
    return () => { active = false; };
  }, []);

  async function request(path: string, body: object) {
    const response = await fetch(path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      credentials: "same-origin", cache: "no-store", body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Ombi halikufanikiwa.");
    return result;
  }

  async function recover(action: "google" | "send_email" | "verify_email") {
    setError(""); setNotice(""); setBusy(true);
    try {
      if (action === "google") {
        const result = await request("/api/account/delivery-pin/google", {});
        window.location.assign(result.url);
      } else {
        const result = await request("/api/account/delivery-pin", { action, code });
        if (!result.success) throw new Error("Uthibitisho haukufanikiwa.");
        if (action === "send_email") {
          setCode(""); setMode("email_code"); setNotice("Msimbo umetumwa kwenye barua pepe yako.");
        } else {
          setCode(""); setMode("verified"); setNotice("Utambulisho umethibitishwa.");
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ombi halikufanikiwa.");
    } finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    if (!validPinConfirmation(newPin, confirmPin)) {
      setError("PIN lazima iwe na tarakimu sita na ithibitisho lifanane."); return;
    }
    if (mode === "normal" && status?.is_set && (!/^\d{6}$/.test(oldPin) || oldPin === newPin)) {
      setError("Weka PIN ya sasa na PIN mpya tofauti."); return;
    }
    setBusy(true);
    try {
      if (mode === "verified") {
        await request("/api/account/delivery-pin", { action: "reset", pin: newPin, confirmPin });
      } else {
        await request("/api/orders/delivery-confirmation", { action: "set_pin", pin: newPin, confirmPin, currentPin: status?.is_set ? oldPin : null });
      }
      setOldPin(""); setNewPin(""); setConfirmPin(""); setMode("normal");
      setStatus({ is_set: true, is_expired: false, is_locked: false });
      setNotice("PIN ya uthibitisho imehifadhiwa.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kuhifadhi PIN.");
    } finally { setBusy(false); }
  }

  function changeMode(next: Mode) {
    setMode(next); setError(""); setNotice(""); setOldPin(""); setNewPin(""); setConfirmPin(""); setCode("");
  }

  const field = "mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm tracking-[0.25em] outline-none focus:border-[#e79508]";
  const button = "rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white disabled:opacity-60";
  const pinField = (label: string, value: string, update: (value: string) => void, current = false) => (
    <label className="block text-sm font-bold text-[#514b43]">
      {label}
      <input required type="password" inputMode="numeric" autoComplete={current ? "current-password" : "new-password"}
        maxLength={6} pattern="[0-9]{6}" value={value}
        onChange={(event) => update(event.target.value.replace(/\D/g, "").slice(0, 6))}
        className={field} placeholder="Tarakimu 6" />
    </label>
  );

  return (
    <section className="rounded-2xl border border-[#eee5d8] bg-white p-5 sm:p-6">
      <p className="text-xs font-black tracking-widest text-[#bd7900]">ORDER SECURITY</p>
      <h2 className="mt-1 text-lg font-black text-[#292622]">PIN ya kuthibitisha kupokea oda</h2>
      <p className="mt-2 text-sm leading-6 text-[#777168]">Tengeneza PIN tofauti na nenosiri la akaunti yako. PIN inahifadhiwa kwa usalama.</p>
      <div className="my-4 rounded-xl bg-[#fffaf0] px-3 py-2 text-xs text-[#76500c]">
        {!status ? "Hali ya PIN haipatikani kwa sasa." : !status.is_set ? "Hali: Bado hujaweka PIN." :
          status.is_locked ? "Hali: Imefungwa kwa muda baada ya majaribio mengi." :
          status.is_expired ? "Hali: PIN imeisha muda wake." : "Hali: PIN imewekwa salama."}
      </div>
      {status && (mode === "normal" || mode === "verified") && (
        <form onSubmit={save} className="space-y-3">
          {mode === "normal" && status.is_set && pinField("Old PIN · PIN ya sasa", oldPin, setOldPin, true)}
          {pinField(status.is_set ? "New PIN · PIN mpya" : "Create PIN · Tengeneza PIN", newPin, setNewPin)}
          {pinField(status.is_set ? "Confirm New PIN · Thibitisha PIN mpya" : "Confirm PIN · Thibitisha PIN", confirmPin, setConfirmPin)}
          <button type="submit" disabled={busy} className={button}>{busy ? "Inahifadhi..." : "Hifadhi PIN ya oda"}</button>
        </form>
      )}
      {status?.is_set && mode === "normal" && (
        <button type="button" onClick={() => changeMode("recover")} className="mt-4 text-sm font-bold text-[#bd7900]">Forgot PIN · Umesahau PIN?</button>
      )}
      {status?.is_set && (mode === "recover" || mode === "email_code") && (
        <div className="space-y-3">
          <p className="text-sm">Thibitisha utambulisho kwa mtoa huduma aliyeunganishwa na akaunti yako.</p>
          {!available && <p role="alert">Uthibitisho wa utambulisho haujawezeshwa.</p>}
          {available && providers.google && <button type="button" disabled={busy} className={button} onClick={() => void recover("google")}>Verify with Google</button>}
          {available && providers.email && mode !== "email_code" && <button type="button" disabled={busy} className={button} onClick={() => void recover("send_email")}>Send email code</button>}
          {available && !providers.google && !providers.email && <p role="alert">Hakuna mtoa huduma anayefaa aliyeunganishwa.</p>}
          {mode === "email_code" && <form onSubmit={(event) => { event.preventDefault(); void recover("verify_email"); }} className="space-y-3">
            <label className="block text-sm font-bold">Msimbo wa barua pepe
              <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className={field}
                value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
            </label>
            <button type="submit" disabled={busy} className={button}>Verify email code</button>
            <button type="button" disabled={busy} onClick={() => void recover("send_email")} className="ml-3 text-sm font-bold">Send again</button>
          </form>}
        </div>
      )}
      {mode !== "normal" && <button type="button" onClick={() => changeMode("normal")} className="mt-4 text-sm font-bold">Cancel</button>}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    </section>
  );
}
