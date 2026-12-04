
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  ShieldCheck,
  LogOut,
  Headset,
  Eye,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

type StaffRole =
  | "agent"
  | "senior_agent"
  | "supervisor"
  | "support_admin";

type TicketStatus =
  | "Open"
  | "In Progress"
  | "Awaiting Customer Response"
  | "Resolved"
  | "Closed";

type Ticket = {
  id: string;
  reference_number: string;
  full_name: string;
  email_masked: string;
  phone_masked: string;
  category: string;
  order_number: string | null;
  subject: string;
  status: TicketStatus;
  created_at: string;
  updated_at: string;
  assigned_to_me: boolean;
  unassigned: boolean;
};

type TicketDetail = {
  id: string;
  reference_number: string;
  subject: string;
  category: string;
  description: string;
  status: TicketStatus;
  created_at: string;
};

const allStatuses: TicketStatus[] = [
  "Open",
  "In Progress",
  "Awaiting Customer Response",
  "Resolved",
  "Closed",
];

function statusesForRole(
  role: StaffRole | null,
): TicketStatus[] {
  if (role === "agent") {
    return [
      "Open",
      "In Progress",
      "Awaiting Customer Response",
    ];
  }

  if (role === "senior_agent") {
    return [
      "Open",
      "In Progress",
      "Awaiting Customer Response",
      "Resolved",
    ];
  }

  return allStatuses;
}

export default function CustomerCareDashboardPage() {
  const router = useRouter();

  const [rows, setRows] = useState<Ticket[]>([]);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("All");

  // Load customer support requests and verify staff access.
  const load = useCallback(async () => {
    setError("");

    const { data: userData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !userData.user) {
      router.replace("/customer-care/login");
      setLoading(false);
      return;
    }

    const { data: staff, error: staffError } = await supabase
      .from("support_staff_memberships")
      .select("role, is_active")
      .eq("user_id", userData.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (staffError || !staff) {
      await supabase.auth.signOut();
      router.replace("/customer-care/login");
      setLoading(false);
      return;
    }

    setRole(staff.role as StaffRole);

    const { data, error: listError } = await supabase.rpc(
      "customer_care_staff_list_requests_v3",
    );

    if (listError) {
      const message = listError.message ?? "";
      setError(
        message.includes("MFA_REQUIRED")
          ? "MFA inahitajika. Toka kisha ingia tena na uthibitishe code ya authenticator."
          : message.includes("RATE_LIMITED")
            ? "Umefanya maombi mengi kwa muda mfupi. Subiri kidogo kisha jaribu tena."
            : "Imeshindikana kupakia maombi. Hakikisha migration ya Customer Care Security Hardening 1.2 imewekwa.",
      );
    } else {
      setRows((data ?? []) as Ticket[]);
    }

    setLoading(false);
  }, [router]);

  // Initial loading is deferred to avoid synchronous state updates
  // inside the React effect.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [load]);

  // Refresh is an explicit user action.
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    await load();
  }, [load]);

  // Open complaint details only when a staff member requests them.
  async function openDetail(id: string) {
    setLoadingDetail(id);
    setError("");

    const { data, error: detailError } = await supabase.rpc(
      "customer_care_staff_get_request_detail_v3",
      { p_request_id: id },
    );

    if (detailError) {
      setError(
        detailError.message.includes("MFA_REQUIRED")
          ? "MFA inahitajika kabla ya kuona taarifa za wateja."
          : detailError.message.includes("RATE_LIMITED")
            ? "Umefanya maombi mengi. Subiri kidogo ujaribu tena."
            : "Chukua ombi kwanza kabla ya kufungua maelezo, au hakikisha una ruhusa.",
      );
    } else {
      const record = Array.isArray(data) ? data[0] : null;
      setDetail((record as TicketDetail | undefined) ?? null);
    }

    setLoadingDetail(null);
  }

  async function claimRequest(id: string) {
    setSaving(id);
    setError("");

    const { error: claimError } = await supabase.rpc(
      "customer_care_staff_claim_request_v3",
      { p_request_id: id },
    );

    if (claimError) {
      setError(
        claimError.message.includes("MFA_REQUIRED")
          ? "MFA inahitajika kabla ya kuchukua ombi."
          : claimError.message.includes("RATE_LIMITED")
            ? "Umefanya maombi mengi. Subiri kidogo ujaribu tena."
            : "Ombi hili limechukuliwa na staff mwingine au huna ruhusa.",
      );
    } else {
      await refresh();
    }

    setSaving(null);
  }

  // Update ticket status using the role-protected server RPC.
  async function updateStatus(
    id: string,
    status: TicketStatus,
  ) {
    setSaving(id);
    setError("");

    const { error: updateError } = await supabase.rpc(
      "customer_care_staff_update_request_status_v3",
      {
        p_request_id: id,
        p_status: status,
      },
    );

    if (updateError) {
      setError(
        updateError.message.includes("MFA_REQUIRED")
          ? "MFA inahitajika kabla ya kubadilisha hali ya ombi."
          : updateError.message.includes("RATE_LIMITED")
            ? "Umefanya maombi mengi. Subiri kidogo ujaribu tena."
            : "Imeshindikana kubadilisha hali ya ombi. Huenda role yako haina ruhusa au ombi halijakabidhiwa kwako.",
      );
    } else {
      if (detail?.id === id) {
        setDetail({ ...detail, status });
      }

      await refresh();
    }

    setSaving(null);
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/customer-care/login");
    router.refresh();
  }

  const visible =
    filter === "All"
      ? rows
      : rows.filter((row) => row.status === filter);

  const pending = rows.filter(
    (row) =>
      row.status === "Open" ||
      row.status === "In Progress",
  ).length;

  const allowedStatuses = statusesForRole(role);

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/"
            className="text-sm font-bold text-[#8a6a3d]"
          >
            ← SELBU MARKET
          </Link>

          <button
            onClick={() => void signOut()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#e9e1d4] bg-white px-4 py-2 text-sm font-bold"
          >
            <LogOut size={16} />
            Toka
          </button>
        </div>

        <header className="my-7 rounded-3xl bg-[#292622] p-7 text-white sm:p-9">
          <div className="flex items-center gap-3 text-[#f5b942]">
            <Headset size={28} />
            <span className="text-xs font-black tracking-widest">
              SELBU MARKET · STAFF WORKSPACE
            </span>
          </div>

          <h1 className="mt-3 text-3xl font-black">
            Customer Care Dashboard
          </h1>

          <p className="mt-2 text-sm text-white/70">
            Simamia maombi kwa ruhusa za role yako.
            Maelezo kamili hufunguliwa na kurekodiwa kwenye audit log.
          </p>

          <div className="mt-5 flex flex-wrap gap-5 text-sm">
            <span>
              <strong className="text-[#f5b942]">
                {rows.length}
              </strong>{" "}
              Maombi yanayoonekana
            </span>

            <span>
              <strong className="text-[#f5b942]">
                {pending}
              </strong>{" "}
              Yanayohitaji hatua
            </span>

            <span className="inline-flex items-center gap-1">
              <ShieldCheck size={15} />
              Role: {role ?? "Inathibitishwa"}
            </span>
          </div>
        </header>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black">
              Maombi ya Wateja
            </h2>

            <p className="text-sm text-[#777168]">
              Orodha ina taarifa za msingi tu; fungua maelezo
              pale yanapohitajika.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="rounded-xl border border-[#e9e1d4] bg-white px-3 py-2.5 text-sm"
            >
              <option value="All">Hali zote</option>

              {allStatuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>

            <button
              onClick={() => void refresh()}
              disabled={loading}
              aria-label="Refresh"
              className="rounded-xl border border-[#e9e1d4] bg-white p-3 disabled:opacity-50"
            >
              <RefreshCw
                size={17}
                className={loading ? "animate-spin" : ""}
              />
            </button>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-10 text-center text-sm text-[#777168]">
            Inapakia maombi...
          </p>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border border-[#eee5d8] bg-white p-8 text-center text-sm text-[#777168]">
            Hakuna maombi kwenye kundi hili.
          </div>
        ) : (
          <div className="space-y-4">
            {visible.map((row) => (
              <article
                key={row.id}
                className="rounded-2xl border border-[#eee5d8] bg-white p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-black tracking-wide text-[#bd7900]">
                      {row.reference_number} · {row.category}
                    </p>

                    <h3 className="mt-1 text-lg font-black">
                      {row.subject}
                    </h3>

                    <p className="mt-1 text-sm text-[#777168]">
                      {row.full_name} · {row.email_masked} ·{" "}
                      {row.phone_masked}
                    </p>
                  </div>

                  <span className="rounded-full bg-[#fff3dc] px-3 py-1 text-xs font-bold">
                    {row.status}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#f0ebe3] pt-4">
                  <p className="text-xs text-[#777168]">
                    Oda: {row.order_number || "Haikutajwa"} ·{" "}
                    {new Date(row.created_at).toLocaleString("sw-TZ")}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    {row.unassigned && (
                      <button
                        onClick={() => void claimRequest(row.id)}
                        disabled={saving === row.id}
                        className="rounded-lg bg-[#292622] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {saving === row.id ? "Inachukua..." : "Chukua ombi"}
                      </button>
                    )}

                    <button
                      onClick={() => void openDetail(row.id)}
                      disabled={loadingDetail === row.id || (row.unassigned && role !== "supervisor")}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#e9e1d4] px-3 py-2 text-xs font-bold disabled:opacity-50"
                    >
                      <Eye size={14} />
                      {loadingDetail === row.id
                        ? "Inafungua..."
                        : row.unassigned && role !== "supervisor"
                          ? "Chukua kwanza"
                          : "Maelezo"}
                    </button>

                    <label className="flex items-center gap-2 text-xs font-bold">
                      Badilisha hali

                      <select
                        disabled={saving === row.id || (row.unassigned && role !== "supervisor") || (!row.assigned_to_me && role !== "supervisor")}
                        value={row.status}
                        onChange={(event) =>
                          void updateStatus(
                            row.id,
                            event.target.value as TicketStatus,
                          )
                        }
                        className="rounded-lg border border-[#e9e1d4] bg-white px-3 py-2 text-xs"
                      >
                        {allowedStatuses.map((status) => (
                          <option key={status}>{status}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDetail(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="ticket-detail-title"
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black text-[#bd7900]">
                  {detail.reference_number} · {detail.category}
                </p>

                <h2
                  id="ticket-detail-title"
                  className="mt-1 text-xl font-black"
                >
                  {detail.subject}
                </h2>
              </div>

              <button
                onClick={() => setDetail(null)}
                aria-label="Funga maelezo"
                className="rounded-lg p-2 hover:bg-[#f5f1eb]"
              >
                <X size={18} />
              </button>
            </div>

            <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-[#403b35]">
              {detail.description}
            </p>

            <p className="mt-5 border-t border-[#eee5d8] pt-3 text-xs text-[#777168]">
              Hali: {detail.status} · Maelezo haya yamefunguliwa
              na kurekodiwa kwenye audit log.
            </p>
          </section>
        </div>
      )}
    </main>
  );
}
