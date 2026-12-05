"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function AcceptStaffInvitePage() {
  const params = useSearchParams();
  const router = useRouter();
  const invitationId = params.get("invite") ?? "";
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState(false);

  async function accept() {
    if (!invitationId) { setError("Invitation link si sahihi."); return; }
    setBusy(true); setError("");
    const { error: acceptError } = await supabase.rpc("platform_accept_staff_invite_v1",{p_invitation_id:invitationId});
    if (acceptError) setError(acceptError.message);
    else { setSuccess(true); router.refresh(); }
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf9f6] px-4 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-[#e8e1d6] bg-white p-7 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#c27a00]">SELBU MARKET · STAFF INVITATION</p>
        <h1 className="mt-3 text-2xl font-black text-[#292622]">Kubali mwaliko wa staff</h1>
        <p className="mt-3 text-sm leading-6 text-[#716a60]">Ingia kwa akaunti yenye email ileile iliyopokea mwaliko. Email lazima iwe imethibitishwa. Mwaliko hutumika mara moja tu na huisha baada ya siku 7.</p>
        {!success ? <>
          <button type="button" onClick={()=>void accept()} disabled={busy || !invitationId} className="mt-6 w-full rounded-xl bg-[#e79508] px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? "Inathibitisha..." : "Kubali mwaliko"}</button>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <Link href="/login" className="mt-4 block text-center text-sm font-semibold text-[#9a6508]">Ingia kwanza</Link>
        </> : <div className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Mwaliko umekubaliwa. Staff membership yako imeanzishwa. <Link href="/customer-care/mfa-setup" className="font-bold underline">Endelea kuweka MFA</Link>.</div>}
      </section>
    </main>
  );
}
