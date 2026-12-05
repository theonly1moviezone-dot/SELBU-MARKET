
"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ClipboardList,
  Send,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

type OrderOption = { id: string; order_number: string };
type OrderItemOption = { id: string; product_name: string; quantity: number };

type RequestRow = {
  id: string;
  reference_number: string;
  subject: string;
  category: string;
  status: string;
  created_at: string;
};

const categories = [
  "Order Issues",
  "Payment Problems",
  "Delivery Problems",
  "Refund Requests",
  "Product Complaints",
  "Account Problems",
  "Technical Issues",
  "Other Inquiries",
];

export default function SupportRequestPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [category, setCategory] = useState(categories[0]);
  const [orderNumber, setOrderNumber] = useState("");
  const [orders, setOrders] = useState<OrderOption[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItemOption[]>([]);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadRequests = useCallback(async () => {
    if (!user) return;

    setFetching(true);

    const { data, error: queryError } = await supabase
      .from("customer_support_requests")
      .select(
        "id,reference_number,subject,category,status,created_at"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (queryError) {
      setError(
        queryError.message.includes("does not exist")
          ? "Support request database haijawekwa bado. Tekeleza migration ya SELBU MARKET kwanza."
          : "Imeshindikana kupakia maombi yako."
      );
    } else {
      setRequests((data ?? []) as RequestRow[]);
    }

    const { data: orderData } = await supabase
      .from("orders")
      .select("id,order_number")
      .eq("buyer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);
    setOrders((orderData ?? []) as OrderOption[]);

    setFetching(false);
  }, [user]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;

    let active = true;

    void Promise.resolve().then(() => {
      if (!active) return;

      const metadata = user.user_metadata ?? {};

      setFullName(
        String(metadata.full_name || metadata.name || "")
      );

      setEmail(user.email || "");

      setPhone(
        String(metadata.phone || metadata.phone_number || "")
      );

      void loadRequests();
    });

    return () => {
      active = false;
    };
  }, [user, loadRequests]);

  async function loadOrderItems() {
    const selectedOrder = orders.find((item) => item.order_number.toLowerCase() === orderNumber.trim().toLowerCase());
    setSelectedOrderItemId("");
    if (!selectedOrder) { setOrderItems([]); return; }
    const { data } = await supabase
      .from("order_items")
      .select("id,product_name,quantity")
      .eq("order_id", selectedOrder.id)
      .order("created_at", { ascending: true });
    setOrderItems((data ?? []) as OrderItemOption[]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user) return;

    const requiresOrderNumber = ["Order Issues","Payment Problems","Delivery Problems","Refund Requests","Product Complaints"].includes(category);
    if (requiresOrderNumber && !orderNumber.trim()) {
      setError("Weka Parent Order ID ili Customer Care iweze kuchunguza oda husika.");
      return;
    }

    setBusy(true);
    setError("");
    setSuccess("");

    const { data: createdRequest, error: insertError } = await supabase
      .rpc("customer_care_customer_create_request_v1", {
        p_full_name: fullName.trim(),
        p_email: email.trim(),
        p_phone: phone.trim(),
        p_category: category,
        p_order_number: orderNumber.trim() || null,
        p_order_item_id: selectedOrderItemId || null,
        p_subject: subject.trim(),
        p_description: description.trim(),
      });
    const createdRow = Array.isArray(createdRequest) ? createdRequest[0] : createdRequest;
    const reference = createdRow?.reference_number as string | undefined;

    if (insertError) {
      setError(
        insertError.message.includes("does not exist")
          ? "Database ya support haijawekwa bado. Tekeleza migration ya supabase/migrations/20261202090000_customer_account_tables.sql."
          : insertError.message
      );

      setBusy(false);
      return;
    }

    if (!reference) {
      setError("Ombi halijathibitishwa na database. Tafadhali jaribu tena.");
      setBusy(false);
      return;
    }

    setSuccess(
      "Ombi lako limetumwa. Namba ya kumbukumbu: " + reference
    );

    setSubject("");
    setDescription("");
    setOrderNumber("");
    setOrderItems([]);
    setSelectedOrderItemId("");

    await loadRequests();

    setBusy(false);
  }

  if (loading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        Inapakia...
      </main>
    );
  }

  const input =
    "mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm outline-none focus:border-[#e79508]";

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/account/support"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#777168]"
        >
          <ArrowLeft size={17} />
          Rudi Customer Care
        </Link>

        <header className="my-6 rounded-3xl bg-[#292622] p-7 text-white">
          <ClipboardList
            size={32}
            className="text-[#f5b942]"
          />

          <p className="mt-4 text-xs font-bold tracking-widest text-[#f5b942]">
            CUSTOMER SUPPORT REQUEST
          </p>

          <h1 className="mt-2 text-3xl font-black">
            Tuma Ombi la Msaada
          </h1>

          <p className="mt-2 text-sm text-white/70">
            Eleza changamoto yako. Ombi litahusishwa na akaunti yako.
          </p>
        </header>

        <form
          onSubmit={submit}
          className="rounded-3xl border border-[#eee5d8] bg-white p-6 sm:p-8"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="text-sm font-bold">
              Jina kamili

              <input
                required
                className={input}
                value={fullName}
                onChange={(event) =>
                  setFullName(event.target.value)
                }
              />
            </label>

            <label className="text-sm font-bold">
              Email

              <input
                required
                type="email"
                className={input}
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
              />
            </label>

            <label className="text-sm font-bold">
              Namba ya simu

              <input
                required
                type="tel"
                className={input}
                value={phone}
                onChange={(event) =>
                  setPhone(event.target.value)
                }
              />
            </label>

            <label className="text-sm font-bold">
              Aina ya msaada

              <select
                className={input}
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value)
                }
              >
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm font-bold">
              Parent Order ID {["Order Issues","Payment Problems","Delivery Problems","Refund Requests","Product Complaints"].includes(category) ? "(inahitajika)" : "(hiari)"}

              <input
                required={["Order Issues","Payment Problems","Delivery Problems","Refund Requests","Product Complaints"].includes(category)}
                placeholder="Mfano: SEL-20261204-XXXXXXXX"
                className={input}
                value={orderNumber}
                onBlur={() => void loadOrderItems()}
                onChange={(event) => {
                  setOrderNumber(event.target.value);
                  setOrderItems([]);
                  setSelectedOrderItemId("");
                }}
              />
              {orderItems.length > 0 && (
                <select className={input} value={selectedOrderItemId} onChange={(event) => setSelectedOrderItemId(event.target.value)}>
                  <option value="">Oda nzima (bidhaa zote)</option>
                  {orderItems.map((item) => <option key={item.id} value={item.id}>{item.product_name} · Qty {item.quantity}</option>)}
                </select>
              )}
            </label>

            <label className="text-sm font-bold">
              Mada ya ombi

              <input
                required
                minLength={4}
                maxLength={140}
                className={input}
                value={subject}
                onChange={(event) =>
                  setSubject(event.target.value)
                }
              />
            </label>
          </div>

          <label className="mt-5 block text-sm font-bold">
            Eleza tatizo kwa undani

            <textarea
              required
              minLength={15}
              maxLength={5000}
              rows={6}
              className={input}
              value={description}
              onChange={(event) =>
                setDescription(event.target.value)
              }
              placeholder="Eleza kilichotokea na msaada unaouhitaji..."
            />
          </label>

          <p className="mt-3 text-xs text-[#8b8174]">
            Attachment haijawezeshwa kwa sasa kwa sababu secure storage bucket haijathibitishwa.
          </p>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          {success && (
            <p
              role="status"
              className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700"
            >
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white disabled:opacity-50"
          >
            <Send size={17} />
            {busy ? "Inatuma..." : "Tuma Ombi"}
          </button>
        </form>

        <section className="mt-8">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black">
                Maombi Yangu
              </h2>

              <p className="text-sm text-[#777168]">
                Maombi yaliyotumwa kupitia akaunti hii.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadRequests()}
              disabled={fetching}
              className="rounded-lg border border-[#eee5d8] bg-white p-2 disabled:opacity-50"
              aria-label="Sasisha"
            >
              <RefreshCw
                size={17}
                className={fetching ? "animate-spin" : ""}
              />
            </button>
          </div>

          {fetching ? (
            <p className="py-6 text-sm text-[#777168]">
              Inapakia maombi...
            </p>
          ) : requests.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-[#eee5d8] bg-white p-6 text-sm text-[#777168]">
              Bado hujatuma ombi lolote.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {requests.map((request) => (
                <article
                  key={request.id}
                  className="rounded-2xl border border-[#eee5d8] bg-white p-5"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <Link
                      href={`/account/support/${request.id}`}
                      className="font-black transition hover:text-[#a16b17]"
                    >
                      {request.subject}
                    </Link>

                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                      {request.status}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-[#777168]">
                    {request.reference_number} · {request.category} ·{" "}
                    {new Date(
                      request.created_at
                    ).toLocaleDateString("sw-TZ")}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
