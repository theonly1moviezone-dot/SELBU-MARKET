"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RefreshCw, ShieldCheck, UserPlus, UserX } from "lucide-react";
import { supabase } from "@/lib/supabase";

type StaffMember = {
  user_id: string;
  email: string | null;
  display_name: string;
  role: "agent" | "senior_agent" | "supervisor" | "support_admin";
  department: string;
  permissions: { actions?: string[] };
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

const departments = ["general","orders","payments","delivery","refunds","seller_support","account_security","technical"];

export default function StaffManagementClient() {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<StaffMember["role"]>("agent");
  const [department, setDepartment] = useState("general");
  const [actions, setActions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [accountUserId, setAccountUserId] = useState("");
  const [accountStatus, setAccountStatus] = useState<"active" | "suspended">("suspended");
  const [accountReason, setAccountReason] = useState("");

  const loadStaff = useCallback(async () => {
    setBusy(true);
    setError("");
    const { data, error: requestError } = await supabase.rpc("platform_admin_list_staff_v1");
    if (requestError) setError(requestError.message);
    else setStaff((data ?? []) as StaffMember[]);
    setBusy(false);
  }, []);

  useEffect(() => {
    let active = true;
    void supabase.rpc("platform_admin_list_staff_v1").then(({ data, error: requestError }) => {
      if (!active) return;
      if (requestError) setError(requestError.message);
      else setStaff((data ?? []) as StaffMember[]);
    });
    return () => { active = false; };
  }, []);

  async function saveStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    let permissionPayload: { actions: string[] } | null = null;
    if (actions.trim()) {
      try {
        const parsed: unknown = JSON.parse(actions);
        if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
          throw new Error("Permissions lazima ziwe JSON array ya action strings.");
        }
        permissionPayload = { actions: parsed as string[] };
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Permissions JSON si sahihi.");
        setBusy(false);
        return;
      }
    }
    const { error: saveError } = await supabase.rpc("platform_admin_set_staff_v1", {
      p_user_id: userId.trim(),
      p_role: role,
      p_department: department,
      p_permissions: permissionPayload,
    });
    if (saveError) setError(saveError.message);
    else {
      setNotice("Staff membership imehifadhiwa.");
      setUserId(""); setActions("");
      await loadStaff();
    }
    setBusy(false);
  }

  async function createInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice(""); setInviteLink("");
    const { data, error: inviteError } = await supabase.rpc("platform_admin_create_staff_invite_v1", {
      p_email: inviteEmail.trim(),
      p_role: role,
      p_department: department,
      p_permissions: null,
    });
    if (inviteError) setError(inviteError.message);
    else {
      setInviteLink(`${window.location.origin}/staff/invite/accept?invite=${data}`);
      setInviteEmail("");
      setNotice("Invitation imetengenezwa. Shiriki link hii na mfanyakazi husika.");
    }
    setBusy(false);
  }

  async function updateAccountStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    const { error: statusError } = await supabase.rpc("platform_admin_set_account_status_v1", {
      p_user_id: accountUserId.trim(),
      p_status: accountStatus,
      p_reason: accountReason.trim() || null,
    });
    if (statusError) setError(statusError.message);
    else {
      setNotice(accountStatus === "suspended" ? "Akaunti imesimamishwa." : "Akaunti imerudishwa kwenye hali ya kawaida.");
      setAccountUserId(""); setAccountReason("");
    }
    setBusy(false);
  }

  async function revokeStaff(targetUserId: string) {
    if (!window.confirm("Una uhakika unataka kufuta ruhusa za staff huyu?")) return;
    setBusy(true); setError(""); setNotice("");
    const { error: revokeError } = await supabase.rpc("platform_admin_revoke_staff_v1", { p_user_id: targetUserId });
    if (revokeError) setError(revokeError.message);
    else { setNotice("Ruhusa za staff zimeondolewa."); await loadStaff(); }
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#e8e1d6] bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-amber-50 p-3 text-amber-700"><UserPlus size={20}/></div>
          <div><h2 className="font-bold text-[#292622]">Ongeza au sasisha staff</h2><p className="text-xs text-[#777168]">Tumia UUID ya mtumiaji aliyesajiliwa tayari kwenye SELBU MARKET.</p></div>
        </div>
        <form onSubmit={saveStaff} className="grid gap-4 md:grid-cols-2">
          <label className="text-sm font-semibold text-[#514b43]">User UUID
            <input required value={userId} onChange={(e)=>setUserId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" className="mt-2 w-full rounded-xl border border-[#e8e1d6] px-3 py-3 font-normal outline-none focus:border-amber-500"/>
          </label>
          <label className="text-sm font-semibold text-[#514b43]">Staff role
            <select value={role} onChange={(e)=>setRole(e.target.value as StaffMember["role"])} className="mt-2 w-full rounded-xl border border-[#e8e1d6] px-3 py-3 font-normal">
              <option value="agent">Agent</option><option value="senior_agent">Senior Agent</option><option value="supervisor">Supervisor</option><option value="support_admin">Support Admin</option>
            </select>
          </label>
          <label className="text-sm font-semibold text-[#514b43]">Department
            <select value={department} onChange={(e)=>setDepartment(e.target.value)} className="mt-2 w-full rounded-xl border border-[#e8e1d6] px-3 py-3 font-normal">
              {departments.map((item)=><option key={item} value={item}>{item.replaceAll("_"," ")}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-[#514b43]">Custom actions (optional JSON array)
            <textarea value={actions} onChange={(e)=>setActions(e.target.value)} rows={3} placeholder='["list_requests","view_request_detail"]' className="mt-2 w-full rounded-xl border border-[#e8e1d6] px-3 py-3 font-mono text-xs font-normal"/>
          </label>
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <button disabled={busy} className="rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white disabled:opacity-60"><ShieldCheck size={16} className="mr-2 inline"/>Hifadhi ruhusa</button>
            <button type="button" onClick={()=>void loadStaff()} disabled={busy} className="rounded-xl border border-[#e8e1d6] px-4 py-3 text-sm font-semibold text-[#514b43]"><RefreshCw size={15} className="mr-2 inline"/>Refresh</button>
          </div>
        </form>
        <p className="mt-4 text-xs leading-5 text-[#81796f]">Custom actions zinazokubalika: list_requests, view_request_detail, update_request_status, claim_request, assign_ticket, add_internal_note, send_customer_reply, escalate_ticket, list_team, update_ticket_fields, lookup_order.</p>
      </section>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

      <section className="rounded-2xl border border-[#e8e1d6] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-bold text-[#292622]">Tuma mwaliko wa staff</h2>
        <p className="mt-1 text-xs leading-5 text-[#777168]">Mwaliko ni wa siku 7 na unaweza kukubaliwa tu na akaunti yenye email iliyothibitishwa inayolingana. Mfumo hautumi email moja kwa moja; nakili link na uitume kwa njia salama.</p>
        <form onSubmit={createInvite} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input required type="email" value={inviteEmail} onChange={(e)=>setInviteEmail(e.target.value)} placeholder="staff@example.com" className="min-w-0 flex-1 rounded-xl border border-[#e8e1d6] px-3 py-3 text-sm"/>
          <button disabled={busy} className="rounded-xl border border-[#d7a34a] px-5 py-3 text-sm font-bold text-[#8b5b09] disabled:opacity-50">Tengeneza invitation</button>
        </form>
        {inviteLink && <div className="mt-4 rounded-xl bg-[#fff8ec] p-3"><p className="break-all text-xs text-[#514b43]">{inviteLink}</p><button type="button" onClick={()=>void navigator.clipboard.writeText(inviteLink)} className="mt-2 text-xs font-bold text-[#9a6508] underline">Copy invitation link</button></div>}
      </section>

      <section className="rounded-2xl border border-[#e8e1d6] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-bold text-[#292622]">Account access control</h2>
        <p className="mt-1 text-xs leading-5 text-[#777168]">Simamisha au rejesha akaunti kwa kutumia Auth User UUID iliyothibitishwa. Sababu itaingia kwenye audit log.</p>
        <form onSubmit={updateAccountStatus} className="mt-4 grid gap-3 md:grid-cols-2">
          <input required value={accountUserId} onChange={(e)=>setAccountUserId(e.target.value)} placeholder="Auth User UUID" className="rounded-xl border border-[#e8e1d6] px-3 py-3 text-sm"/>
          <select value={accountStatus} onChange={(e)=>setAccountStatus(e.target.value as "active" | "suspended")} className="rounded-xl border border-[#e8e1d6] px-3 py-3 text-sm"><option value="suspended">Suspend account</option><option value="active">Restore account</option></select>
          <input value={accountReason} onChange={(e)=>setAccountReason(e.target.value)} maxLength={1000} placeholder="Sababu (hiari)" className="rounded-xl border border-[#e8e1d6] px-3 py-3 text-sm md:col-span-2"/>
          <button disabled={busy} className="rounded-xl border border-red-200 px-5 py-3 text-sm font-bold text-red-700 disabled:opacity-50 md:col-span-2">Hifadhi account status</button>
        </form>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#e8e1d6] bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-[#eee8df] px-5 py-4"><h2 className="font-bold text-[#292622]">Staff memberships</h2><span className="text-xs text-[#777168]">{staff.length} records</span></div>
        {busy && staff.length === 0 ? <p className="p-6 text-sm text-[#777168]">Inapakia...</p> : staff.length === 0 ? <p className="p-6 text-sm text-[#777168]">Hakuna staff memberships bado.</p> : (
          <div className="divide-y divide-[#eee8df]">
            {staff.map((member)=><article key={member.user_id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="break-all text-sm font-bold text-[#292622]">{member.display_name}</p><p className="break-all text-xs text-[#777168]">{member.email ?? member.user_id}</p><p className="mt-1 text-xs text-[#777168]">{member.role.replaceAll("_"," ")} · {member.department.replaceAll("_"," ")}</p><p className="mt-1 text-xs text-[#777168]">{(member.permissions?.actions ?? []).join(", ")}</p><span className={member.is_active ? "mt-2 inline-flex rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700" : "mt-2 inline-flex rounded-full bg-gray-100 px-2 py-1 text-[11px] font-bold text-gray-600"}>{member.is_active ? "ACTIVE" : "REVOKED"}</span></div>
              {member.is_active && <button type="button" disabled={busy} onClick={()=>void revokeStaff(member.user_id)} className="inline-flex items-center justify-center rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"><UserX size={15} className="mr-2"/>Revoke</button>}
            </article>)}
          </div>
        )}
      </section>
    </div>
  );
}
