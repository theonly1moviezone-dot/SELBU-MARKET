
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bell, CheckCheck, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

type NotificationRow = {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
};

export default function AccountNotificationsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [items, setItems] = useState<NotificationRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  const load = useCallback(async () => {
    if (!user) return;

    setPageLoading(true);
    setError("");

    const { data, error: queryError } = await supabase
      .from("notifications")
      .select("id,title,message,type,is_read,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (queryError) {
      console.error("NOTIFICATIONS LOAD ERROR:", queryError);
      setError("Imeshindikana kupakia notifications. Jaribu tena.");
    } else {
      setItems((data ?? []) as NotificationRow[]);
    }

    setPageLoading(false);
  }, [user]);

  useEffect(() => {
    if (loading || !user) return;

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void load();
      }
    });

    return () => {
      active = false;
    };
  }, [loading, user, load]);

  async function markRead(id: string) {
    if (!user) return;

    setBusy(true);
    setError("");
    setNotice("");

    const { error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      console.error("MARK NOTIFICATION READ ERROR:", updateError);
      setError("Imeshindikana kuweka notification kuwa imesomwa.");
    } else {
      setItems((current) =>
        current.map((item) =>
          item.id === id
            ? { ...item, is_read: true }
            : item
        )
      );
    }

    setBusy(false);
  }

  async function markAllRead() {
    if (!user) return;

    setBusy(true);
    setError("");
    setNotice("");

    const { error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (updateError) {
      console.error("MARK ALL NOTIFICATIONS READ ERROR:", updateError);
      setError("Imeshindikana kusoma notifications zote.");
    } else {
      setItems((current) =>
        current.map((item) => ({
          ...item,
          is_read: true,
        }))
      );

      setNotice("Notifications zote zimewekwa kuwa zimesomwa.");
    }

    setBusy(false);
  }

  const unread = items.filter((item) => !item.is_read).length;

  if (loading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        <p className="text-sm font-semibold text-[#777168]">
          Inapakia notifications...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#8a6a3d] hover:text-[#bd7900]"
        >
          <ArrowLeft size={16} />
          Rudi kwenye akaunti
        </Link>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#292622] p-6 text-white">
          <div className="flex items-center gap-3">
            <Bell className="text-[#f5b942]" size={28} />

            <div>
              <h1 className="text-2xl font-black">
                Notifications
              </h1>

              <p className="mt-1 text-sm text-white/70">
                Taarifa zako zote za akaunti na oda.
              </p>
            </div>
          </div>

          <span className="rounded-full bg-white/10 px-3 py-2 text-sm font-bold">
            {unread} hazijasomwa
          </span>
        </div>

        <div className="my-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={pageLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-[#eee5d8] bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-50"
          >
            <RefreshCw
              size={15}
              className={pageLoading ? "animate-spin" : ""}
            />
            Sasisha
          </button>

          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={busy || unread === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            <CheckCheck size={15} />
            Soma zote
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {notice && (
          <p
            role="status"
            className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-700"
          >
            {notice}
          </p>
        )}

        <section className="overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
          {pageLoading ? (
            <div className="p-12 text-center text-sm text-[#777168]">
              Inapakia taarifa...
            </div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center">
              <Bell
                className="mx-auto text-[#c6bfb4]"
                size={32}
              />

              <p className="mt-3 font-bold">
                Bado huna notifications
              </p>

              <p className="mt-1 text-sm text-[#777168]">
                Taarifa mpya zitaonekana hapa.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#f0ebe3]">
              {items.map((item) => (
                <article
                  key={item.id}
                  className={`flex flex-col gap-3 p-5 sm:flex-row ${
                    item.is_read ? "bg-white" : "bg-[#fffaf0]"
                  }`}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]">
                    <Bell size={18} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-black">
                        {item.title}
                      </h2>

                      {!item.is_read && (
                        <span className="rounded-full bg-[#fff0cc] px-2 py-0.5 text-[10px] font-bold text-[#9a6500]">
                          Mpya
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-sm leading-6 text-[#777168]">
                      {item.message}
                    </p>

                    <p className="mt-2 text-xs text-[#a39b90]">
                      {new Date(item.created_at).toLocaleString(
                        "sw-TZ",
                        {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }
                      )}
                    </p>
                  </div>

                  {!item.is_read && (
                    <button
                      type="button"
                      onClick={() => void markRead(item.id)}
                      disabled={busy}
                      className="self-start text-xs font-bold text-[#bd7900] hover:underline disabled:opacity-50"
                    >
                      Weka imesomwa
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
