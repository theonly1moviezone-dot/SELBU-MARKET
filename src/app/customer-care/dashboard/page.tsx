"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Clock3,
  Headset,
  LogOut,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  X,
  Send,
  StickyNote,
  UserRound,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

type StaffRole = "agent" | "senior_agent" | "supervisor" | "support_admin";
type TicketStatus = "Open" | "In Progress" | "Awaiting Customer Response" | "Resolved" | "Closed";
type Priority = "low" | "normal" | "high" | "urgent";
type Department =
  | "general"
  | "orders"
  | "payments"
  | "delivery"
  | "refunds"
  | "seller_support"
  | "account_security"
  | "technical";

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
  priority: Priority;
  department: Department;
  escalation_level: number;
  sla_due_at: string | null;
  last_message_at: string | null;
  assigned_to: string | null;
  assigned_to_me: boolean;
  unassigned: boolean;
};

type TicketDetail = Ticket & { description: string };
type ConversationEntry = {
  id: string;
  entry_type: "message" | "internal_note";
  sender_user_id: string;
  body: string;
  created_at: string;
};
type TeamMember = { user_id: string; role: StaffRole; display_name: string };
type JsonRecord = Record<string, unknown>;
type OrderContext = { order: JsonRecord; buyer: JsonRecord; items: JsonRecord[]; payments: JsonRecord[]; refunds: JsonRecord[]; refund_requests: JsonRecord[]; cancellation_requests: JsonRecord[]; payouts: JsonRecord[] };

const statuses: TicketStatus[] = [
  "Open",
  "In Progress",
  "Awaiting Customer Response",
  "Resolved",
  "Closed",
];
const priorities: Priority[] = ["urgent", "high", "normal", "low"];
const departments: { value: Department; label: string }[] = [
  { value: "general", label: "General support" },
  { value: "orders", label: "Orders" },
  { value: "payments", label: "Payments" },
  { value: "delivery", label: "Delivery" },
  { value: "refunds", label: "Refunds" },
  { value: "seller_support", label: "Seller support" },
  { value: "account_security", label: "Account security" },
  { value: "technical", label: "Technical" },
];

const statusLabel: Record<TicketStatus, string> = {
  Open: "Mpya",
  "In Progress": "Inaendelea",
  "Awaiting Customer Response": "Inasubiri mteja",
  Resolved: "Imetatuliwa",
  Closed: "Imefungwa",
};
const priorityLabel: Record<Priority, string> = {
  urgent: "Dharura",
  high: "Juu",
  normal: "Kawaida",
  low: "Chini",
};

function allowedStatuses(role: StaffRole | null): TicketStatus[] {
  if (role === "agent") return ["Open", "In Progress", "Awaiting Customer Response"];
  if (role === "senior_agent") return ["Open", "In Progress", "Awaiting Customer Response", "Resolved"];
  return statuses;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("sw-TZ", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function priorityClass(priority: Priority) {
  if (priority === "urgent") return "bg-rose-100 text-rose-800";
  if (priority === "high") return "bg-orange-100 text-orange-800";
  if (priority === "low") return "bg-slate-100 text-slate-600";
  return "bg-amber-100 text-amber-800";
}

function statusClass(status: TicketStatus) {
  if (status === "Resolved" || status === "Closed") return "bg-emerald-100 text-emerald-800";
  if (status === "Awaiting Customer Response") return "bg-violet-100 text-violet-800";
  if (status === "In Progress") return "bg-sky-100 text-sky-800";
  return "bg-amber-100 text-amber-800";
}

export default function CustomerCareDashboardPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Ticket[]>([]);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [staffId, setStaffId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [conversation, setConversation] = useState<ConversationEntry[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [composer, setComposer] = useState<"reply" | "note">("reply");
  const [message, setMessage] = useState("");
  const [escalationReason, setEscalationReason] = useState("");
  const [showEscalation, setShowEscalation] = useState(false);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [selectedAssignee, setSelectedAssignee] = useState("");
  const [selectedPriority, setSelectedPriority] = useState<Priority>("normal");
  const [selectedDepartment, setSelectedDepartment] = useState<Department>("general");
  const [orderLookupInput, setOrderLookupInput] = useState("");
  const [orderContext, setOrderContext] = useState<OrderContext | null>(null);
  const [orderLookupBusy, setOrderLookupBusy] = useState(false);
  const [revealedContacts, setRevealedContacts] = useState<JsonRecord | null>(null);
  const [analytics, setAnalytics] = useState<JsonRecord | null>(null);
  const [inboundChannel, setInboundChannel] = useState("whatsapp");
  const [inboundCategory, setInboundCategory] = useState("Order Issues");
  const [inboundSubject, setInboundSubject] = useState("");
  const [inboundDescription, setInboundDescription] = useState("");
  const [verificationMethod, setVerificationMethod] = useState("Account ownership + order details");
  const [intakeNote, setIntakeNote] = useState("");
  const [customerConfirmed, setCustomerConfirmed] = useState(false);

  const load = useCallback(async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    setLoading(true);
    setError("");
    if (authError || !authData.user) {
      router.replace("/customer-care/login");
      setLoading(false);
      return;
    }

    const { data: membership, error: membershipError } = await supabase
      .from("support_staff_memberships")
      .select("role,is_active")
      .eq("user_id", authData.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (membershipError || !membership) {
      await supabase.auth.signOut();
      router.replace("/customer-care/login");
      setLoading(false);
      return;
    }

    setStaffId(authData.user.id);
    setRole(membership.role as StaffRole);

    const { data, error: listError } = await supabase.rpc(
      "customer_care_staff_list_requests_v4",
      {
        p_search: search || null,
        p_status: statusFilter || null,
        p_priority: priorityFilter || null,
        p_department: departmentFilter || null,
        p_limit: 150,
      },
    );

    if (listError) {
      const text = listError.message ?? "";
      setError(
        text.includes("MFA_REQUIRED")
          ? "MFA inahitajika. Ingia tena na uthibitishe authenticator."
          : text.includes("RATE_LIMITED")
            ? "Umefanya maombi mengi kwa muda mfupi. Subiri kidogo kisha jaribu tena."
            : "Imeshindikana kupakia dashboard. Hakikisha SQL ya Customer Care 1.2 na Command Center 1.3 ime-run.",
      );
      setRows([]);
    } else {
      setRows((data ?? []) as Ticket[]);
    }
    const { data: analyticsData, error: analyticsError } = await supabase.rpc("customer_care_staff_get_analytics_v1", { p_from: null, p_to: null });
    if (!analyticsError && analyticsData) setAnalytics(analyticsData as JsonRecord);
    setLoading(false);
  }, [router, search, statusFilter, priorityFilter, departmentFilter]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
      return undefined;
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const stats = useMemo(() => ({
    total: rows.length,
    open: rows.filter((row) => row.status === "Open").length,
    active: rows.filter((row) => row.status === "In Progress").length,
    waiting: rows.filter((row) => row.status === "Awaiting Customer Response").length,
    urgent: rows.filter((row) => row.priority === "urgent").length,
    unassigned: rows.filter((row) => row.unassigned).length,
  }), [rows]);

  async function openTicket(ticketId: string) {
    setLoadingDetail(true);
    setError("");
    setSuccess("");
    const [detailResult, conversationResult] = await Promise.all([
      supabase.rpc("customer_care_staff_get_request_detail_v4", { p_request_id: ticketId }),
      supabase.rpc("customer_care_staff_get_conversation_v1", { p_request_id: ticketId }),
    ]);
    if (detailResult.error) {
      const text = detailResult.error.message ?? "";
      setError(
        text.includes("MFA_REQUIRED")
          ? "MFA inahitajika kabla ya kuona taarifa za mteja."
          : text.includes("RATE_LIMITED")
            ? "Umefikia kikomo cha maombi. Subiri kidogo."
            : "Huna ruhusa ya kuona ticket hii. Chukua ticket kwanza au wasiliana na supervisor.",
      );
      setDetail(null);
    } else {
      const record = Array.isArray(detailResult.data) ? detailResult.data[0] : null;
      const ticket = (record as TicketDetail | undefined) ?? null;
      setDetail(ticket);
      if (ticket) {
        setSelectedAssignee(ticket.assigned_to ?? "");
        setSelectedPriority(ticket.priority);
        setSelectedDepartment(ticket.department);
      }
      if (role === "supervisor" || role === "support_admin") {
        const { data: teamData, error: teamError } = await supabase.rpc("customer_care_staff_list_team_v1");
        if (!teamError) setTeam((teamData ?? []) as TeamMember[]);
      }
    }
    if (conversationResult.error) {
      setConversation([]);
      if (!detailResult.error) setError("Maelezo yamefunguka, lakini mazungumzo hayakuweza kupakiwa.");
    } else {
      setConversation((conversationResult.data ?? []) as ConversationEntry[]);
    }
    setMessage("");
    setLoadingDetail(false);
  }

  async function lookupOrder() {
    const orderNumber = orderLookupInput.trim();
    if (!orderNumber) return;
    setOrderLookupBusy(true); setError(""); setSuccess(""); setRevealedContacts(null);
    const { data, error: lookupError } = await supabase.rpc("customer_care_staff_lookup_order_v1", { p_order_number: orderNumber });
    if (lookupError) {
      setOrderContext(null);
      setError(lookupError.message.includes("MFA_REQUIRED") ? "MFA AAL2 inahitajika kabla ya kutafuta oda." :
        lookupError.message.includes("ORDER_NOT_FOUND") ? "Order ID haijapatikana. Hakiki namba uliyoingiza." :
        lookupError.message.includes("RATE_LIMITED") ? "Umefanya utafutaji mwingi. Subiri kidogo." :
        "Imeshindikana kufungua taarifa za oda. Hakikisha SQL mpya ya Order-Centric Customer Care ime-run.");
    } else setOrderContext(data as OrderContext);
    setOrderLookupBusy(false);
  }

  async function revealOrderContacts() {
    if (!orderContext?.order?.order_number) return;
    setSaving(true); setError("");
    const { data, error: revealError } = await supabase.rpc("customer_care_staff_reveal_order_contacts_v1", { p_order_number: String(orderContext.order.order_number) });
    if (revealError) setError(revealError.message.includes("CONTACT_REVEAL_REQUIRES_SENIOR_ROLE")
      ? "Senior Agent, Supervisor au Support Admin pekee ndiye anayeruhusiwa kufungua mawasiliano."
      : revealError.message.includes("MFA_REQUIRED") ? "MFA AAL2 inahitajika." : "Imeshindikana kufungua mawasiliano.");
    else setRevealedContacts(data as JsonRecord);
    setSaving(false);
  }

  async function recordInboundComplaint() {
    if (!orderContext?.buyer?.user_id || !orderContext?.order?.order_number) return;
    if (!customerConfirmed) {
      setError("Thibitisha kuwa mteja ndiye aliyeanzisha mawasiliano na amekubali ombi lirekodiwe.");
      return;
    }
    if (inboundSubject.trim().length < 4 || inboundDescription.trim().length < 15 || verificationMethod.trim().length < 3) {
      setError("Jaza mada, maelezo ya kutosha na njia ya kuthibitisha mteja.");
      return;
    }
    setSaving(true); setError(""); setSuccess("");
    const { data, error: intakeError } = await supabase.rpc("customer_care_staff_record_inbound_request_v1", {
      p_buyer_id: String(orderContext.buyer.user_id),
      p_order_number: String(orderContext.order.order_number),
      p_category: inboundCategory,
      p_subject: inboundSubject.trim(),
      p_description: inboundDescription.trim(),
      p_channel: inboundChannel,
      p_customer_confirmed: customerConfirmed,
      p_verification_method: verificationMethod.trim(),
      p_intake_note: intakeNote.trim() || null,
    });
    if (intakeError) {
      setError(intakeError.message.includes("MFA_REQUIRED") ? "MFA AAL2 inahitajika." : "Imeshindikana kurekodi ombi. Hakiki buyer, Order ID na taarifa zote.");
    } else {
      const result = data as JsonRecord;
      setSuccess("Ombi la mteja limehifadhiwa. Ticket Reference: " + String(result.reference_number ?? "imeundwa"));
      setInboundSubject(""); setInboundDescription(""); setIntakeNote("");
      await load();
    }
    setSaving(false);
  }

  async function claimTicket(ticketId: string) {
    setSaving(true);
    setError("");
    const { error: actionError } = await supabase.rpc(
      "customer_care_staff_claim_request_v3",
      { p_request_id: ticketId },
    );
    if (actionError) {
      setError(actionError.message.includes("MFA_REQUIRED")
        ? "Thibitisha MFA kabla ya kuchukua ticket."
        : "Ticket imeshachukuliwa na staff mwingine au huna ruhusa.");
    } else {
      setSuccess("Ticket imekabidhiwa kwenye foleni yako.");
      await load();
    }
    setSaving(false);
  }

  async function changeStatus(ticketId: string, nextStatus: TicketStatus) {
    setSaving(true);
    setError("");
    const { error: actionError } = await supabase.rpc(
      "customer_care_staff_update_request_status_v4",
      { p_request_id: ticketId, p_status: nextStatus },
    );
    if (actionError) {
      setError(actionError.message.includes("MFA_REQUIRED")
        ? "Thibitisha MFA kabla ya kubadilisha status."
        : "Imeshindikana kubadilisha status. Hakikisha ticket imechukuliwa na role yako inaruhusiwa.");
    } else {
      if (detail?.id === ticketId) setDetail({ ...detail, status: nextStatus });
      setSuccess("Hali ya ticket imesasishwa.");
      await load();
    }
    setSaving(false);
  }

  async function submitConversation() {
    if (!detail || !message.trim()) return;
    setSaving(true);
    setError("");
    const rpc = composer === "note"
      ? "customer_care_staff_add_internal_note_v1"
      : "customer_care_staff_send_reply_v1";
    const { error: actionError } = await supabase.rpc(rpc, {
      p_request_id: detail.id,
      p_body: message.trim(),
    });
    if (actionError) {
      setError(actionError.message.includes("MFA_REQUIRED")
        ? "MFA inahitajika."
        : actionError.message.includes("RATE_LIMITED")
          ? "Umefikia kikomo cha kutuma ujumbe. Subiri kidogo."
          : "Ujumbe haukutumwa. Hakikisha ticket imechukuliwa na wewe.");
    } else {
      setMessage("");
      setSuccess(composer === "note" ? "Internal note imehifadhiwa." : "Jibu limerekodiwa kwenye mazungumzo ya mteja.");
      const { data } = await supabase.rpc("customer_care_staff_get_conversation_v1", { p_request_id: detail.id });
      setConversation((data ?? []) as ConversationEntry[]);
      await load();
    }
    setSaving(false);
  }

  async function escalateTicket() {
    if (!detail || escalationReason.trim().length < 5) return;
    setSaving(true);
    setError("");
    const { error: actionError } = await supabase.rpc(
      "customer_care_staff_escalate_ticket_v1",
      { p_request_id: detail.id, p_reason: escalationReason.trim() },
    );
    if (actionError) {
      setError(actionError.message.includes("MFA_REQUIRED")
        ? "MFA inahitajika."
        : "Imeshindikana ku-escalate ticket. Hakikisha una role ya senior staff.");
    } else {
      setEscalationReason("");
      setShowEscalation(false);
      setSuccess("Ticket ime-escalate kwa ngazi ya juu.");
      await openTicket(detail.id);
      await load();
    }
    setSaving(false);
  }

  async function assignTicket() {
    if (!detail) return;
    setSaving(true);
    setError("");
    const { error: actionError } = await supabase.rpc(
      "customer_care_staff_assign_request_v1",
      { p_request_id: detail.id, p_assignee: selectedAssignee || null },
    );
    if (actionError) {
      setError(actionError.message.includes("MFA_REQUIRED")
        ? "MFA inahitajika."
        : "Imeshindikana kukabidhi ticket. Hakikisha una role ya supervisor/admin.");
    } else {
      setSuccess(selectedAssignee ? "Ticket imekabidhiwa kwa staff aliyechaguliwa." : "Ticket imeondolewa kwenye assignment.");
      await openTicket(detail.id);
      await load();
    }
    setSaving(false);
  }

  async function saveTicketFields() {
    if (!detail) return;
    setSaving(true);
    setError("");
    const { error: actionError } = await supabase.rpc(
      "customer_care_staff_update_ticket_fields_v1",
      {
        p_request_id: detail.id,
        p_priority: selectedPriority,
        p_department: selectedDepartment,
      },
    );
    if (actionError) {
      setError(actionError.message.includes("MFA_REQUIRED")
        ? "MFA inahitajika."
        : "Huna ruhusa ya kubadilisha priority au department.");
    } else {
      setDetail({ ...detail, priority: selectedPriority, department: selectedDepartment });
      setSuccess("Priority na department zimesasishwa.");
      await load();
    }
    setSaving(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/customer-care/login");
    router.refresh();
  }

  const permittedStatuses = allowedStatuses(role);

  return (
    <main className="min-h-screen bg-[#f5f3ef] text-[#24221f]">
      <div className="border-b border-[#e9e5dd] bg-white">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#26231f] text-[#f4b844]">
              <Headset size={23} />
            </div>
            <div>
              <p className="text-[11px] font-black tracking-[.2em] text-[#a16b17]">SELBU MARKET</p>
              <p className="text-lg font-black tracking-tight">Customer Care Command Center</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 rounded-full bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 sm:inline-flex">
              <ShieldCheck size={15} /> Secure staff workspace
            </span>
            <span className="rounded-xl border border-[#ece7df] bg-[#faf9f6] px-3 py-2 text-xs font-bold text-[#615b52]">
              {role ? role.replace("_", " ") : "Inathibitisha role"}
            </span>
            <button onClick={() => void signOut()} className="inline-flex items-center gap-2 rounded-xl border border-[#e9e5dd] px-3 py-2 text-sm font-bold hover:bg-[#f8f6f2]">
              <LogOut size={16} /> <span className="hidden sm:inline">Toka</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-7 sm:py-9">
        <section className="relative overflow-hidden rounded-[28px] bg-[#28251f] p-6 text-white shadow-sm sm:p-8">
          <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[35px] border-white/[0.04]" />
          <div className="pointer-events-none absolute -bottom-36 right-48 h-64 w-64 rounded-full bg-[#d99122]/10 blur-2xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[.2em] text-[#f3bb58]">
                <Activity size={15} /> Support operations
              </p>
              <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Habari, timu ya Customer Care.</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-white/65">
                Dhibiti maombi, chunguza changamoto, wasiliana na wateja na rekodi kila hatua kwa usalama.
              </p>
            </div>
            <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-sm font-bold text-white transition hover:bg-white/15 disabled:opacity-50">
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Sasisha taarifa
            </button>
          </div>
        </section>

        {error && <div role="alert" className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}
        {success && <div role="status" className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</div>}

        <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {[
            { label: "Tickets zinazoonekana", value: stats.total, icon: Ticket, tone: "text-[#a16b17]", bg: "bg-amber-50" },
            { label: "Mpya", value: stats.open, icon: MessageSquare, tone: "text-sky-700", bg: "bg-sky-50" },
            { label: "Zinashughulikiwa", value: stats.active, icon: Activity, tone: "text-indigo-700", bg: "bg-indigo-50" },
            { label: "Zinasubiri mteja", value: stats.waiting, icon: Clock3, tone: "text-violet-700", bg: "bg-violet-50" },
            { label: "Dharura", value: stats.urgent, icon: AlertTriangle, tone: "text-rose-700", bg: "bg-rose-50" },
            { label: "Hazijachukuliwa", value: stats.unassigned, icon: UserRound, tone: "text-slate-700", bg: "bg-slate-100" },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.label} className="rounded-2xl border border-[#eae6df] bg-white p-4 shadow-[0_2px_12px_rgba(30,25,15,.025)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#777168]">{item.label}</span>
                  <span className={`grid h-9 w-9 place-items-center rounded-xl ${item.bg} ${item.tone}`}><Icon size={17} /></span>
                </div>
                <p className="mt-3 text-3xl font-black tabular-nums">{item.value}</p>
              </article>
            );
          })}
        </section>
        <p className="mt-2 text-[11px] text-[#8b8479]">Takwimu hizi zinahesabu tickets zinazoonekana kwenye foleni yako na filters ulizochagua; si hesabu ya tickets zote za mfumo.</p>

        <section className="mt-7 rounded-[26px] border border-[#e9e5dd] bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[11px] font-black uppercase tracking-[.16em] text-[#a16b17]">Order investigation</p><h2 className="mt-1 text-xl font-black">Chunguza oda kwa Parent Order ID</h2><p className="mt-1 text-sm text-[#777168]">Buyer, sellers, bidhaa, malipo, delivery, refunds na payout.</p></div><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">MFA + Audit protected</span></div>
          <form onSubmit={(event) => { event.preventDefault(); void lookupOrder(); }} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input value={orderLookupInput} onChange={(event) => setOrderLookupInput(event.target.value)} placeholder="Ingiza Parent Order ID" className="min-w-0 flex-1 rounded-xl border border-[#e9e5dd] bg-[#fcfbf9] px-4 py-3 text-sm outline-none focus:border-[#d89a35]" />
            <button type="submit" disabled={orderLookupBusy || !orderLookupInput.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#292622] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"><Search size={16} />{orderLookupBusy ? "Inatafuta..." : "Tafuta oda"}</button>
          </form>
          {orderContext && <div className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Parent Order ID",orderContext.order.order_number],["Hali ya oda",orderContext.order.status],["Jumla (TZS)",orderContext.order.total_amount],["Tarehe",orderContext.order.created_at]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-[#f8f6f2] p-3"><p className="text-[11px] text-[#777168]">{String(label)}</p><p className="mt-1 break-all text-sm font-black">{String(value??"—")}</p></div>)}</div>
            <div className="grid gap-3 lg:grid-cols-2">
              <article className="rounded-xl border border-[#eee9e1] p-4"><h3 className="font-black">Buyer</h3><p className="mt-2 text-sm">{String(orderContext.buyer.full_name??"Mteja")}</p><p className="text-sm text-[#777168]">{String(orderContext.buyer.email_masked??"Hidden")} · {String(orderContext.buyer.phone_masked??"Hidden")}</p><p className="mt-2 text-xs text-[#777168]">Delivery: {String(orderContext.order.delivery_address??"Haijawekwa")} · {String(orderContext.order.delivery_phone_masked??"Hidden")}</p></article>
              <article className="rounded-xl border border-[#eee9e1] p-4"><h3 className="font-black">Mawasiliano binafsi</h3><p className="mt-2 text-xs text-[#777168]">Namba kamili hazionekani moja kwa moja. Senior Agent, Supervisor au Support Admin anaweza kuzifungua; kila ufunguzi unaandikwa kwenye audit log.</p>{(role==="senior_agent"||role==="supervisor"||role==="support_admin")&&<button type="button" onClick={()=>void revealOrderContacts()} disabled={saving} className="mt-3 rounded-lg border border-[#d9c9a8] bg-[#fff8e9] px-3 py-2 text-xs font-bold text-[#80520c] disabled:opacity-50">{saving?"Inafungua...":"Fungua mawasiliano (audit)"}</button>}
                {revealedContacts&&<div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs"><p className="font-black">Buyer</p><p>{String((revealedContacts.buyer as JsonRecord|undefined)?.name??"—")} · {String((revealedContacts.buyer as JsonRecord|undefined)?.email??"—")}</p><p>Account: {String((revealedContacts.buyer as JsonRecord|undefined)?.account_phone??"—")} · Delivery: {String((revealedContacts.buyer as JsonRecord|undefined)?.delivery_phone??"—")}</p><p className="mt-2 font-black">Sellers</p>{Array.isArray(revealedContacts.sellers)&&revealedContacts.sellers.map((seller,index)=>{const item=seller as JsonRecord;return <p key={String(item.seller_id??index)}>{String(item.business_name??"Seller")} ({String(item.sub_order_number??"—")}): {String(item.phone??"Hakuna simu")}</p>;})}</div>}</article>
            </div>
            <div><h3 className="mb-2 font-black">Bidhaa na Seller Sub-Orders ({orderContext.items.length})</h3><div className="space-y-2">{orderContext.items.map((item,index)=><article key={String(item.order_item_id??index)} className="rounded-xl border border-[#eee9e1] p-4"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-bold">{String(item.product_name??"Bidhaa")}</p><p className="text-xs text-[#777168]">{String(item.seller_name??"Seller")} · {String(item.sub_order_number??"Sub-order haipo")}</p></div><span className="rounded-full bg-[#f8f6f2] px-3 py-1 text-xs font-bold">{String(item.status??"—")}</span></div><p className="mt-2 text-xs text-[#777168]">Qty: {String(item.quantity??"—")} · Bei: TSh {String(item.unit_price??"—")} · Delivery: {String(item.delivery_provider??"Haijawekwa")} · Tracking: {String(item.tracking_number??"—")}</p><p className="mt-1 text-xs text-[#777168]">Seller: {String(item.seller_phone_masked??"Hidden")} · Commission: TSh {String(item.commission_amount??"—")}</p></article>)}</div></div>
            <div className="grid gap-3 lg:grid-cols-2"><article className="rounded-xl border border-[#eee9e1] p-4"><h3 className="font-black">Malipo ({orderContext.payments.length})</h3>{orderContext.payments.length===0?<p className="mt-2 text-xs text-[#777168]">Hakuna payment transaction iliyorekodiwa.</p>:orderContext.payments.map((payment,index)=><p key={index} className="mt-2 text-xs">{String(payment.provider_name??"Provider")} · {String(payment.payment_method??"—")} · TSh {String(payment.amount??"—")} · {String(payment.payment_status??"—")} · Ref: {String(payment.provider_transaction_reference??"—")}</p>)}</article>
              <article className="rounded-xl border border-[#eee9e1] p-4"><h3 className="font-black">Refunds, cancellation na payout</h3><p className="mt-2 text-xs">Refunds: {orderContext.refunds.length} · Maombi ya refund: {orderContext.refund_requests.length} · Cancellation: {orderContext.cancellation_requests.length}</p>{[...orderContext.refund_requests,...orderContext.cancellation_requests].map((request,index)=><p key={index} className="mt-1 text-xs">{String(request.request_reference??"Request")} · {String(request.reason_code??"—")} · {String(request.request_status??"—")}</p>)}<p className="mt-2 text-xs text-[#777168]">Payout records: {orderContext.payouts.length}</p>{orderContext.payouts.map((payout,index)=><p key={index} className="mt-1 text-xs">{String(payout.seller_id??"—")} · {String(payout.eligibility_status??"—")} · Net TSh {String(payout.net_amount??"—")}</p>)}</article></div>
            <article className="rounded-xl border border-[#e9e5dd] bg-[#fffaf1] p-4">
              <h3 className="font-black">Rekodi malalamiko yaliyoanzishwa na mteja</h3>
              <p className="mt-1 text-xs text-[#777168]">Kwa simu, WhatsApp au email. Hakikisha mteja amethibitishwa na yeye ndiye aliyeanzisha mawasiliano. Mfumo hautengenezi ticket moja kwa moja bila staff kurekodi.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold">Channel<select value={inboundChannel} onChange={e=>setInboundChannel(e.target.value)} className="mt-1 w-full rounded-lg border border-[#e9e5dd] bg-white p-2.5"><option value="whatsapp">WhatsApp</option><option value="phone">Simu</option><option value="email">Email</option></select></label>
                <label className="text-xs font-bold">Aina ya tatizo<select value={inboundCategory} onChange={e=>setInboundCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-[#e9e5dd] bg-white p-2.5">{["Order Issues","Payment Problems","Delivery Problems","Refund Requests","Product Complaints","Account Problems","Technical Issues","Other Inquiries"].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
                <label className="text-xs font-bold sm:col-span-2">Mada<input value={inboundSubject} onChange={e=>setInboundSubject(e.target.value)} maxLength={140} className="mt-1 w-full rounded-lg border border-[#e9e5dd] bg-white p-2.5" placeholder="Mada fupi ya malalamiko" /></label>
                <label className="text-xs font-bold sm:col-span-2">Maelezo<textarea value={inboundDescription} onChange={e=>setInboundDescription(e.target.value)} minLength={15} maxLength={5000} rows={3} className="mt-1 w-full rounded-lg border border-[#e9e5dd] bg-white p-2.5" placeholder="Andika maelezo ya mteja bila kubadilisha maana yake." /></label>
                <label className="text-xs font-bold">Njia ya verification<input value={verificationMethod} onChange={e=>setVerificationMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-[#e9e5dd] bg-white p-2.5" /></label>
                <label className="text-xs font-bold">Internal intake note (hiari)<input value={intakeNote} onChange={e=>setIntakeNote(e.target.value)} className="mt-1 w-full rounded-lg border border-[#e9e5dd] bg-white p-2.5" /></label>
              </div>
              <label className="mt-3 flex items-start gap-2 text-xs text-[#514a40]"><input type="checkbox" checked={customerConfirmed} onChange={e=>setCustomerConfirmed(e.target.checked)} className="mt-0.5" /><span>Nimethibitisha kuwa mteja mwenye akaunti hii ndiye aliyeanzisha mawasiliano na amethibitisha kuwa malalamiko yake yarekodiwe.</span></label>
              <button type="button" onClick={()=>void recordInboundComplaint()} disabled={saving || !customerConfirmed} className="mt-3 rounded-xl bg-[#292622] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving?"Inahifadhi...":"Hifadhi complaint kama ticket"}</button>
            </article>
          </div>}
        </section>
        {analytics&&<section className="mt-5 rounded-[26px] border border-[#e9e5dd] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[11px] font-black uppercase tracking-[.16em] text-[#a16b17]">System-wide analytics</p><h2 className="mt-1 text-xl font-black">Customer Care · siku 30 zilizopita</h2></div><span className="text-xs text-[#777168]">Database nzima, si tickets 150</span></div><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-6">{[["Tickets",analytics.tickets_total],["Orders zilizoathirika",analytics.affected_orders],["Mpya",analytics.open_tickets],["Zinashughulikiwa",analytics.in_progress_tickets],["Follow-up",analytics.follow_up_required],["Resolved/Closed",analytics.resolved_or_closed]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-[#f8f6f2] p-3"><p className="text-xs text-[#777168]">{String(label)}</p><p className="mt-1 text-2xl font-black tabular-nums">{String(value??0)}</p></div>)}</div><div className="mt-4 grid gap-4 sm:grid-cols-2"><div><h3 className="text-sm font-black">Channels</h3><div className="mt-2 flex flex-wrap gap-2">{Array.isArray(analytics.channels)&&analytics.channels.map((entry,index)=>{const item=entry as JsonRecord;return <span key={index} className="rounded-lg bg-[#f8f6f2] px-3 py-2 text-xs">{String(item.channel)}: <b>{String(item.count)}</b></span>;})}</div></div><div><h3 className="text-sm font-black">Categories</h3><div className="mt-2 flex flex-wrap gap-2">{Array.isArray(analytics.categories)&&analytics.categories.map((entry,index)=>{const item=entry as JsonRecord;return <span key={index} className="rounded-lg bg-[#f8f6f2] px-3 py-2 text-xs">{String(item.category)}: <b>{String(item.count)}</b></span>;})}</div></div></div></section>}
        <section className="mt-7 overflow-hidden rounded-[26px] border border-[#e9e5dd] bg-white shadow-[0_5px_24px_rgba(30,25,15,.035)]">
          <div className="border-b border-[#eeeae4] px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-black">Ticket management</h2>
                <p className="mt-1 text-sm text-[#777168]">Tafuta kwa reference, mada au namba ya oda.</p>
              </div>
              <span className="rounded-full bg-[#f7f4ee] px-3 py-1.5 text-xs font-bold text-[#625a4e]">{rows.length} tickets</span>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); }} className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.5fr)_repeat(3,minmax(145px,1fr))_auto]">
              <label className="relative block">
                <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#918a7f]" />
                <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Tafuta ticket..." className="w-full rounded-xl border border-[#e9e5dd] bg-[#fcfbf9] py-3 pl-10 pr-3 text-sm outline-none transition focus:border-[#d89a35]" />
              </label>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border border-[#e9e5dd] bg-[#fcfbf9] px-3 py-3 text-sm outline-none focus:border-[#d89a35]">
                <option value="">Status zote</option>{statuses.map((item) => <option key={item} value={item}>{statusLabel[item]}</option>)}
              </select>
              <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="rounded-xl border border-[#e9e5dd] bg-[#fcfbf9] px-3 py-3 text-sm outline-none focus:border-[#d89a35]">
                <option value="">Priority zote</option>{priorities.map((item) => <option key={item} value={item}>{priorityLabel[item]}</option>)}
              </select>
              <select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)} className="rounded-xl border border-[#e9e5dd] bg-[#fcfbf9] px-3 py-3 text-sm outline-none focus:border-[#d89a35]">
                <option value="">Idara zote</option>{departments.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#28251f] px-5 py-3 text-sm font-bold text-white hover:bg-[#3b352c]"><SlidersHorizontal size={16} /> Tumia filters</button>
            </form>
          </div>

          {loading ? (
            <div className="grid min-h-56 place-items-center text-sm text-[#777168]"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" /> Inapakia foleni...</span></div>
          ) : rows.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f7f4ee] text-[#9b8c75]"><Ticket size={24} /></div>
              <h3 className="mt-4 font-black">Hakuna ticket zilizopatikana</h3>
              <p className="mt-1 text-sm text-[#777168]">Badilisha filters au jaribu kutafuta kwa reference nyingine.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#f0ede8]">
              {rows.map((row) => (
                <article key={row.id} className="px-5 py-5 transition hover:bg-[#fdfcf9] sm:px-6">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-black tracking-wide text-[#a16b17]">{row.reference_number}</span>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${priorityClass(row.priority)}`}>{priorityLabel[row.priority]}</span>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusClass(row.status)}`}>{statusLabel[row.status]}</span>
                        {row.escalation_level > 0 && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[10px] font-bold text-rose-700">Escalation L{row.escalation_level}</span>}
                      </div>
                      <h3 className="mt-2 truncate text-base font-black text-[#292622]">{row.subject}</h3>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#777168]">
                        <span>{row.full_name}</span><span>{row.category}</span><span>Idara: {departments.find((item) => item.value === row.department)?.label ?? row.department}</span>
                        <span>Oda: {row.order_number || "Haijaunganishwa"}</span><span>{formatDate(row.created_at)}</span>
                      </div>
                      <p className="mt-2 text-[11px] text-[#918a7f]">{row.unassigned ? "Bado haijachukuliwa" : row.assigned_to_me ? "Imechukuliwa na wewe" : "Imechukuliwa na staff mwingine"}{row.sla_due_at ? ` · SLA: ${formatDate(row.sla_due_at)}` : ""}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {row.unassigned && <button onClick={() => void claimTicket(row.id)} disabled={saving} className="rounded-xl bg-[#28251f] px-3.5 py-2.5 text-xs font-bold text-white disabled:opacity-50">Chukua ticket</button>}
                      <button onClick={() => void openTicket(row.id)} disabled={loadingDetail || (row.unassigned && role !== "supervisor" && role !== "support_admin") || (!row.assigned_to_me && !row.unassigned && role !== "supervisor" && role !== "support_admin")} className="inline-flex items-center gap-2 rounded-xl border border-[#e8e3da] px-3.5 py-2.5 text-xs font-bold text-[#39342c] hover:bg-[#f7f4ee] disabled:opacity-40">
                        Fungua workspace <ArrowUpRight size={14} />
                      </button>
                      <label className="sr-only" htmlFor={`status-${row.id}`}>Badilisha status</label>
                      <select id={`status-${row.id}`} value={row.status} disabled={saving || (!row.assigned_to_me && role !== "supervisor" && role !== "support_admin")} onChange={(event) => void changeStatus(row.id, event.target.value as TicketStatus)} className="max-w-44 rounded-xl border border-[#e8e3da] bg-white px-3 py-2.5 text-xs font-bold disabled:opacity-40">
                        {permittedStatuses.map((item) => <option key={item} value={item}>{statusLabel[item]}</option>)}
                      </select>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171511]/65 p-2 backdrop-blur-sm sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="ticket-workspace-title" className="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-[26px] bg-[#f7f5f0] shadow-2xl">
            <header className="flex items-start justify-between gap-4 border-b border-[#e8e3da] bg-white px-5 py-4 sm:px-7">
              <div className="min-w-0">
                <p className="text-[11px] font-black tracking-[.16em] text-[#a16b17]">{detail.reference_number} · {detail.category}</p>
                <h2 id="ticket-workspace-title" className="mt-1 truncate text-xl font-black sm:text-2xl">{detail.subject}</h2>
                <p className="mt-1 text-xs text-[#777168]">{detail.full_name} · {detail.email_masked} · {detail.phone_masked}</p>
              </div>
              <button onClick={() => setDetail(null)} aria-label="Funga workspace" className="rounded-xl border border-[#eee9e1] p-2 hover:bg-[#f7f4ee]"><X size={19} /></button>
            </header>
            <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,.8fr)]">
              <div className="space-y-5 p-4 sm:p-6">
                <article className="rounded-2xl border border-[#e9e5dd] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-black">Maelezo ya changamoto</h3>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusClass(detail.status)}`}>{statusLabel[detail.status]}</span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#514b42]">{detail.description}</p>
                  <div className="mt-4 grid gap-3 border-t border-[#f0ede8] pt-4 text-xs sm:grid-cols-2">
                    <div><span className="text-[#8a8378]">Oda iliyotajwa</span><p className="mt-1 font-bold">{detail.order_number || "Hakuna namba ya oda"}</p></div>
                    <div><span className="text-[#8a8378]">Imefunguliwa</span><p className="mt-1 font-bold">{formatDate(detail.created_at)}</p></div>
                    <div><span className="text-[#8a8378]">Priority / Department</span><p className="mt-1 font-bold">{priorityLabel[detail.priority]} · {detail.department}</p></div>
                    <div><span className="text-[#8a8378]">SLA deadline</span><p className="mt-1 font-bold">{formatDate(detail.sla_due_at)}</p></div>
                  </div>
                </article>

                <article className="rounded-2xl border border-[#e9e5dd] bg-white p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-black">Mawasiliano na kumbukumbu</h3>
                    <span className="text-xs text-[#8a8378]">{conversation.length} entries</span>
                  </div>
                  <div className="mt-4 space-y-3">
                    {conversation.length === 0 ? <p className="rounded-xl bg-[#faf9f6] p-4 text-sm text-[#8a8378]">Bado hakuna ujumbe au internal notes kwenye ticket hii.</p> : conversation.map((entry) => (
                      <div key={entry.id} className={`rounded-2xl p-4 ${entry.entry_type === "internal_note" ? "border border-amber-200 bg-amber-50" : "border border-[#ece8e1] bg-[#faf9f6]"}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-xs font-black">{entry.entry_type === "internal_note" ? <><StickyNote size={14} /> Internal note · Staff only</> : <><MessageSquare size={14} /> Ujumbe wa mteja/staff</>}</span>
                          <span className="text-[10px] text-[#8a8378]">{formatDate(entry.created_at)}</span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#514b42]">{entry.body}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-5 border-t border-[#f0ede8] pt-4">
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => setComposer("reply")} className={`rounded-lg px-3 py-2 text-xs font-bold ${composer === "reply" ? "bg-[#28251f] text-white" : "bg-[#f3f0e9] text-[#514b42]"}`}><MessageSquare size={13} className="mr-1 inline" /> Jibu mteja</button>
                      <button onClick={() => setComposer("note")} className={`rounded-lg px-3 py-2 text-xs font-bold ${composer === "note" ? "bg-amber-700 text-white" : "bg-amber-50 text-amber-800"}`}><StickyNote size={13} className="mr-1 inline" /> Internal note</button>
                    </div>
                    <textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={4} maxLength={10000} placeholder={composer === "note" ? "Andika maelezo ya ndani kwa staff pekee..." : "Andika jibu litakalohifadhiwa kama mawasiliano ya mteja..."} className="mt-3 w-full resize-y rounded-xl border border-[#e8e3da] bg-white p-3 text-sm outline-none focus:border-[#d89a35]" />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] text-[#8a8378]">{composer === "note" ? "Mteja hataona internal note hii." : "Ujumbe utahifadhiwa kwenye thread; email/SMS notification haijaunganishwa bado."}</p>
                      <button onClick={() => void submitConversation()} disabled={saving || !message.trim()} className="inline-flex items-center gap-2 rounded-xl bg-[#28251f] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"><Send size={14} /> {composer === "note" ? "Hifadhi note" : "Hifadhi jibu"}</button>
                    </div>
                  </div>
                </article>
              </div>
              <aside className="space-y-4 border-t border-[#e8e3da] bg-[#f0eee8] p-4 sm:p-6 lg:border-l lg:border-t-0">
                <div className="rounded-2xl border border-[#e5e0d7] bg-white p-5">
                  <h3 className="font-black">Ticket controls</h3>
                  <label className="mt-4 block text-xs font-bold text-[#6e675c]">Badilisha status</label>
                  <select value={detail.status} disabled={saving || (!detail.assigned_to || detail.assigned_to !== staffId) && role !== "supervisor" && role !== "support_admin"} onChange={(event) => void changeStatus(detail.id, event.target.value as TicketStatus)} className="mt-2 w-full rounded-xl border border-[#e8e3da] bg-white px-3 py-3 text-sm font-bold">
                    {permittedStatuses.map((item) => <option key={item} value={item}>{statusLabel[item]}</option>)}
                  </select>
                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-[#f7f5f0] p-3"><span className="text-[#8a8378]">Priority</span><p className="mt-1 font-black">{priorityLabel[detail.priority]}</p></div>
                    <div className="rounded-xl bg-[#f7f5f0] p-3"><span className="text-[#8a8378]">Escalation</span><p className="mt-1 font-black">Level {detail.escalation_level}</p></div>
                  </div>
                  {(role === "senior_agent" || role === "supervisor" || role === "support_admin") && (
                    <div className="mt-4 border-t border-[#eeeae4] pt-4">
                      <h4 className="text-xs font-black uppercase tracking-wide text-[#71695e]">Ticket classification</h4>
                      <label className="mt-3 block text-xs font-bold text-[#6e675c]">Priority</label>
                      <select value={selectedPriority} onChange={(event) => setSelectedPriority(event.target.value as Priority)} className="mt-1 w-full rounded-xl border border-[#e8e3da] bg-white px-3 py-2.5 text-sm">
                        {priorities.map((item) => <option key={item} value={item}>{priorityLabel[item]}</option>)}
                      </select>
                      <label className="mt-3 block text-xs font-bold text-[#6e675c]">Department</label>
                      <select value={selectedDepartment} onChange={(event) => setSelectedDepartment(event.target.value as Department)} className="mt-1 w-full rounded-xl border border-[#e8e3da] bg-white px-3 py-2.5 text-sm">
                        {departments.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                      </select>
                      <button onClick={() => void saveTicketFields()} disabled={saving || (selectedPriority === detail.priority && selectedDepartment === detail.department)} className="mt-3 w-full rounded-xl bg-[#28251f] px-3 py-2.5 text-xs font-bold text-white disabled:opacity-40">Hifadhi mabadiliko</button>
                    </div>
                  )}
                  {(role === "supervisor" || role === "support_admin") && (
                    <div className="mt-4 border-t border-[#eeeae4] pt-4">
                      <h4 className="text-xs font-black uppercase tracking-wide text-[#71695e]">Assign ticket</h4>
                      <label className="mt-3 block text-xs font-bold text-[#6e675c]">Mkabidhi kwa staff</label>
                      <select value={selectedAssignee} onChange={(event) => setSelectedAssignee(event.target.value)} className="mt-1 w-full rounded-xl border border-[#e8e3da] bg-white px-3 py-2.5 text-sm">
                        <option value="">Ondoa assignment</option>
                        {team.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name} · {member.role.replace("_", " ")}</option>)}
                      </select>
                      <button onClick={() => void assignTicket()} disabled={saving || selectedAssignee === (detail.assigned_to ?? "")} className="mt-3 w-full rounded-xl border border-[#e8e3da] px-3 py-2.5 text-xs font-bold disabled:opacity-40">Hifadhi assignment</button>
                    </div>
                  )}
                </div>
                {(role === "senior_agent" || role === "supervisor" || role === "support_admin") && (
                  <div className="rounded-2xl border border-[#e5e0d7] bg-white p-5">
                    <h3 className="font-black">Escalation</h3>
                    <p className="mt-1 text-xs leading-5 text-[#777168]">Peleka changamoto kwa ngazi ya juu na hifadhi sababu kwenye audit trail.</p>
                    {!showEscalation ? (
                      <button onClick={() => setShowEscalation(true)} className="mt-3 w-full rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800">Escalate ticket</button>
                    ) : (
                      <>
                        <textarea value={escalationReason} onChange={(event) => setEscalationReason(event.target.value)} rows={3} maxLength={1000} placeholder="Eleza sababu ya escalation..." className="mt-3 w-full rounded-xl border border-[#e8e3da] p-3 text-sm outline-none focus:border-rose-400" />
                        <div className="mt-2 flex gap-2">
                          <button onClick={() => setShowEscalation(false)} className="flex-1 rounded-lg border border-[#e8e3da] px-3 py-2 text-xs font-bold">Ghairi</button>
                          <button onClick={() => void escalateTicket()} disabled={saving || escalationReason.trim().length < 5} className="flex-1 rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">Thibitisha</button>
                        </div>
                      </>
                    )}
                  </div>
                )}
                <div className="rounded-2xl border border-[#e5e0d7] bg-white p-5">
                  <h3 className="font-black">Audit & privacy</h3>
                  <p className="mt-2 text-xs leading-5 text-[#777168]">Ufunguaji wa maelezo, mawasiliano, mabadiliko ya hali na escalation vinadhibitiwa na server-side RPC zenye staff role checks, MFA AAL2 na audit trail.</p>
                  <p className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-emerald-800"><ShieldCheck size={14} /> Protected staff workspace</p>
                </div>
              </aside>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
