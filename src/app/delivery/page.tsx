"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Task = {
  assignment_id: string;
  status: "accepted" | "handover_reported";
  instructions: string | null;
  order_reference: string;
  product_name: string;
  quantity: number;
  delivery_address: string | null;
  delivery_phone: string | null;
  location: {
    latitude: number;
    longitude: number;
    accuracy_m: number | null;
    updated_at: string;
  } | null;
};

export default function DeliveryDashboardPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/delivery/tasks", {
        cache: "no-store",
        credentials: "same-origin",
      });

      if (response.status === 401) {
        router.replace("/login?next=" + encodeURIComponent("/delivery"));
        return;
      }

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Imeshindikana kupata kazi.");
      }

      setError("");
      setTasks(Array.isArray(result.tasks) ? result.tasks : []);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Imeshindikana kupata kazi."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function handover(assignmentId: string) {
    setBusy(assignmentId);
    setError("");

    try {
      const response = await fetch("/api/delivery/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        credentials: "same-origin",
        body: JSON.stringify({ assignmentId }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "Imeshindikana kuripoti handover.");
      }

      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Imeshindikana kuripoti handover."
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] p-4 text-[#292622] sm:p-7">
      <div className="mx-auto max-w-4xl">
        <Link href="/" className="text-sm font-semibold text-[#9a6500]">
          ← SELBU MARKET
        </Link>

        <header className="my-6">
          <p className="text-xs font-black tracking-widest text-[#d18a12]">
            DELIVERY PERSON
          </p>
          <h1 className="mt-2 text-3xl font-black">Kazi zangu za delivery</h1>
          <p className="mt-2 text-sm text-[#777168]">
            Unaona kazi ulizopewa pekee. Huwezi kuona PIN ya buyer, malipo,
            wallet au oda nyingine.
          </p>
        </header>

        {error ? (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {loading ? (
          <p className="rounded-xl bg-white p-8 text-center">
            Inapakia kazi...
          </p>
        ) : tasks.length === 0 ? (
          <p className="rounded-xl border border-[#e9e1d4] bg-white p-8 text-center text-sm text-[#777168]">
            Huna kazi ya delivery uliyopewa kwa sasa.
          </p>
        ) : (
          <div className="space-y-4">
            {tasks.map((task) => (
              <article
                key={task.assignment_id}
                className="space-y-3 rounded-2xl border border-[#e9e1d4] bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#a66c09]">
                      {task.order_reference}
                    </p>
                    <h2 className="mt-1 font-black">{task.product_name}</h2>
                    <p className="text-xs text-[#777168]">
                      Idadi: {task.quantity}
                    </p>
                  </div>
                  <span className="rounded-full bg-[#fff2d9] px-3 py-1 text-xs font-bold">
                    {task.status}
                  </span>
                </div>

                <div className="rounded-xl bg-[#faf8f4] p-3 text-sm">
                  <p>
                    <strong>Anwani:</strong>{" "}
                    {task.delivery_address || "Haijawekwa"}
                  </p>
                  <p className="mt-1">
                    <strong>Simu ya delivery:</strong>{" "}
                    {task.delivery_phone || "Haijawekwa"}
                  </p>
                  {task.instructions ? (
                    <p className="mt-1">
                      <strong>Maelekezo:</strong> {task.instructions}
                    </p>
                  ) : null}
                </div>

                {task.location ? (
                  <div className="rounded-xl border border-[#ead9b8] p-3 text-sm">
                    <p className="font-bold">GPS iliyoshirikiwa na buyer</p>
                    <p className="mt-1">
                      {task.location.latitude.toFixed(6)},{" "}
                      {task.location.longitude.toFixed(6)}
                    </p>
                    <p className="mt-1 text-xs text-[#777168]">
                      Ilisasishwa:{" "}
                      {new Date(task.location.updated_at).toLocaleString("sw-TZ")}
                    </p>
                    <a
                      className="mt-2 inline-block font-bold text-[#9a6500] underline"
                      href={
                        "https://www.google.com/maps?q=" +
                        task.location.latitude +
                        "," +
                        task.location.longitude
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Fungua kwenye ramani
                    </a>
                  </div>
                ) : (
                  <p className="text-xs text-[#777168]">
                    Buyer hajashiriki GPS. Tumia anwani ya delivery.
                  </p>
                )}

                {task.status === "accepted" ? (
                  <button
                    type="button"
                    disabled={busy === task.assignment_id}
                    onClick={() => void handover(task.assignment_id)}
                    className="rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
                  >
                    {busy === task.assignment_id
                      ? "Inatuma..."
                      : "Nimeripoti kumkabidhi buyer"}
                  </button>
                ) : (
                  <p className="text-sm font-semibold text-green-800">
                    Handover imeripotiwa. Buyer lazima athibitishe mwenyewe kwa
                    Order PIN.
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
