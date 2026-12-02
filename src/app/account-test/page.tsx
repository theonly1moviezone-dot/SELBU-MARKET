
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Database,
  ShieldCheck,
  UserRound,
  ExternalLink,
} from "lucide-react";

import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

type TestStatus = "success" | "error" | "warning" | "loading";

type TestResult = {
  name: string;
  description: string;
  status: TestStatus;
  message: string;
  details?: string;
  count?: number | null;
  sample?: unknown;
};

const initialTests: TestResult[] = [
  {
    name: "Authentication",
    description: "Kukagua mtumiaji aliyeingia",
    status: "loading",
    message: "Inasubiri...",
  },
  {
    name: "Orders",
    description: "Kukagua oda za mnunuzi",
    status: "loading",
    message: "Inasubiri...",
  },
  {
    name: "Wishlist",
    description: "Kukagua bidhaa zilizohifadhiwa",
    status: "loading",
    message: "Inasubiri...",
  },
  {
    name: "Notifications",
    description: "Kukagua notifications",
    status: "loading",
    message: "Inasubiri...",
  },
  {
    name: "Seller Application",
    description: "Kukagua maombi ya kuwa seller",
    status: "loading",
    message: "Inasubiri...",
  },
];

function getErrorDetails(error: {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}) {
  return [
    error.code ? `Code: ${error.code}` : "",
    error.message ? `Message: ${error.message}` : "",
    error.details ? `Details: ${error.details}` : "",
    error.hint ? `Hint: ${error.hint}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function StatusIcon({ status }: { status: TestStatus }) {
  if (status === "success") {
    return <CheckCircle2 className="text-green-600" size={22} />;
  }

  if (status === "error") {
    return <XCircle className="text-red-600" size={22} />;
  }

  if (status === "warning") {
    return <AlertTriangle className="text-amber-600" size={22} />;
  }

  return (
    <RefreshCw
      className="animate-spin text-blue-600"
      size={22}
    />
  );
}

function ResultCard({ result }: { result: TestResult }) {
  const borderColor =
    result.status === "success"
      ? "border-green-200"
      : result.status === "error"
        ? "border-red-200"
        : result.status === "warning"
          ? "border-amber-200"
          : "border-blue-200";

  return (
    <div className={`rounded-2xl border bg-white p-4 ${borderColor}`}>
      <div className="flex items-start gap-3">
        <StatusIcon status={result.status} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-[#292622]">
              {result.name}
            </h3>

            {result.count !== undefined && result.count !== null && (
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-700">
                Count: {result.count}
              </span>
            )}
          </div>

          <p className="mt-1 text-sm text-gray-500">
            {result.description}
          </p>

          <p className="mt-2 whitespace-pre-wrap break-words text-sm font-medium text-[#292622]">
            {result.message}
          </p>

          {result.details && (
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-red-50 p-3 text-xs text-red-800">
              {result.details}
            </pre>
          )}

          {result.sample !== undefined && (
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-bold text-blue-700">
                Angalia sample data
              </summary>

              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-gray-50 p-3 text-xs text-gray-700">
                {JSON.stringify(result.sample, null, 2)}
              </pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AccountTestPage() {
  const { user, loading: authLoading } = useAuth();

  const [tests, setTests] = useState<TestResult[]>(initialTests);
  const [testing, setTesting] = useState(false);
  const [lastTested, setLastTested] = useState("");

  const runTests = useCallback(async () => {
    setTesting(true);

    setTests(
      initialTests.map((test) => ({
        ...test,
        status: "loading",
        message: "Inakagua...",
        details: undefined,
        count: undefined,
        sample: undefined,
      }))
    );

    const results: TestResult[] = [];

    // 1. AUTHENTICATION TEST
    try {
      const { data, error } = await supabase.auth.getUser();

      if (error) {
        results.push({
          name: "Authentication",
          description: "Kukagua mtumiaji aliyeingia",
          status: "error",
          message: "Supabase imeshindwa kupata user.",
          details: getErrorDetails(error),
        });
      } else if (!data.user) {
        results.push({
          name: "Authentication",
          description: "Kukagua mtumiaji aliyeingia",
          status: "warning",
          message: "Hakuna user aliyeingia kwenye session.",
        });
      } else {
        results.push({
          name: "Authentication",
          description: "Kukagua mtumiaji aliyeingia",
          status: "success",
          message: "Authentication inafanya kazi.",
          sample: {
            id: data.user.id,
            role: data.user.role,
            authenticated: true,
          },
        });
      }
    } catch (error) {
      results.push({
        name: "Authentication",
        description: "Kukagua mtumiaji aliyeingia",
        status: "error",
        message: "Kumetokea exception wakati wa Authentication.",
        details:
          error instanceof Error ? error.message : String(error),
      });
    }

    // Kama hakuna user, hatuwezi kufanya queries za account.
    if (!user) {
      const remaining = initialTests.slice(1).map((test) => ({
        ...test,
        status: "warning" as const,
        message: "Haijajaribiwa kwa sababu hakuna user aliyeingia.",
      }));

      setTests([...results, ...remaining]);
      setTesting(false);
      setLastTested(new Date().toLocaleString());
      return;
    }

    // 2-5. DATABASE TESTS
    const databaseTests = await Promise.all([
      (async (): Promise<TestResult> => {
        const { data, error, count } = await supabase
          .from("orders")
          .select(
            "id, order_number, status, total_amount, created_at",
            { count: "exact" }
          )
          .eq("buyer_id", user.id)
          .order("created_at", { ascending: false })
          .limit(5);

        if (error) {
          return {
            name: "Orders",
            description: "Kukagua oda za mnunuzi",
            status: "error",
            message: "Query ya orders imeshindwa.",
            details: getErrorDetails(error),
          };
        }

        return {
          name: "Orders",
          description: "Kukagua oda za mnunuzi",
          status: "success",
          message: "Orders table inapatikana na query imefanikiwa.",
          count,
          sample: data,
        };
      })(),

      (async (): Promise<TestResult> => {
        const { data, error, count } = await supabase
          .from("buyer_wishlist")
          .select("id", { count: "exact" })
          .eq("user_id", user.id)
          .limit(5);

        if (error) {
          return {
            name: "Wishlist",
            description: "Kukagua bidhaa zilizohifadhiwa",
            status: "error",
            message: "Query ya wishlist imeshindwa.",
            details: getErrorDetails(error),
          };
        }

        return {
          name: "Wishlist",
          description: "Kukagua bidhaa zilizohifadhiwa",
          status: "success",
          message: "Wishlist table inapatikana.",
          count,
          sample: data,
        };
      })(),

      (async (): Promise<TestResult> => {
        const { data, error, count } = await supabase
          .from("notifications")
          .select(
            "id, title, message, type, is_read, created_at",
            { count: "exact" }
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(5);

        if (error) {
          return {
            name: "Notifications",
            description: "Kukagua notifications",
            status: "error",
            message: "Query ya notifications imeshindwa.",
            details: getErrorDetails(error),
          };
        }

        return {
          name: "Notifications",
          description: "Kukagua notifications",
          status: "success",
          message: "Notifications table inapatikana.",
          count,
          sample: data,
        };
      })(),

      (async (): Promise<TestResult> => {
        const { data, error, count } = await supabase
          .from("seller_applications")
          .select("id, business_name, status, created_at", {
            count: "exact",
          })
          .eq("user_id", user.id)
          .limit(5);

        if (error) {
          return {
            name: "Seller Application",
            description: "Kukagua maombi ya kuwa seller",
            status: "error",
            message: "Query ya seller applications imeshindwa.",
            details: getErrorDetails(error),
          };
        }

        return {
          name: "Seller Application",
          description: "Kukagua maombi ya kuwa seller",
          status: "success",
          message: "Seller applications table inapatikana.",
          count,
          sample: data,
        };
      })(),
    ]);

    setTests([...results, ...databaseTests]);
    setTesting(false);
    setLastTested(new Date().toLocaleString());
  }, [user]);

  // Anzisha tests baada ya auth loading kuisha.
  useEffect(() => {
    if (authLoading) return;

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void runTests();
      }
    });

    return () => {
      active = false;
    };
  }, [authLoading, runTests]);

  const passed = tests.filter(
    (test) => test.status === "success"
  ).length;

  const failed = tests.filter(
    (test) => test.status === "error"
  ).length;

  const warnings = tests.filter(
    (test) => test.status === "warning"
  ).length;

  if (authLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        <RefreshCw className="animate-spin text-[#e79508]" size={30} />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-4xl">
        <header className="rounded-3xl bg-[#292622] p-6 text-white sm:p-8">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#f5b942] text-[#292622]">
              <Activity size={25} />
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#f5b942]">
                SELBU MARKET
              </p>
              <h1 className="text-2xl font-black sm:text-3xl">
                Account Diagnostics
              </h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-6 text-white/75">
            Ukurasa huu unakagua Authentication, Supabase database,
            RLS access na taarifa za account.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href="/account"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#292622]"
            >
              Account <ExternalLink size={15} />
            </Link>

            <Link
              href="/orders"
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold text-white"
            >
              Orders <ExternalLink size={15} />
            </Link>
          </div>
        </header>

        <section className="mt-6 rounded-2xl border border-[#eadfce] bg-white p-5">
          <div className="flex items-center gap-3">
            <UserRound className="text-[#b77908]" size={22} />
            <div>
              <h2 className="font-bold">Current Session</h2>
              <p className="text-sm text-gray-500">
                Hali ya akaunti iliyoingia
              </p>
            </div>
          </div>

          {user ? (
            <div className="mt-4 space-y-2 text-sm">
              <p>
                <strong>Login:</strong>{" "}
                <span className="text-green-700">Authenticated</span>
              </p>
              <p className="break-all">
                <strong>User ID:</strong> {user.id}
              </p>
              <p>
                <strong>Role:</strong> {user.role}
              </p>
            </div>
          ) : (
            <p className="mt-4 text-sm font-medium text-amber-700">
              Hakuna user aliyeingia. Ingia kwenye account kisha jaribu tena.
            </p>
          )}
        </section>

        <section className="mt-6 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-green-200 bg-white p-4">
            <CheckCircle2 className="text-green-600" />
            <p className="mt-2 text-2xl font-black">{passed}</p>
            <p className="text-xs text-gray-500">Passed</p>
          </div>

          <div className="rounded-2xl border border-red-200 bg-white p-4">
            <XCircle className="text-red-600" />
            <p className="mt-2 text-2xl font-black">{failed}</p>
            <p className="text-xs text-gray-500">Failed</p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-white p-4">
            <AlertTriangle className="text-amber-600" />
            <p className="mt-2 text-2xl font-black">{warnings}</p>
            <p className="text-xs text-gray-500">Warnings</p>
          </div>
        </section>

        <section className="mt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black">Test Results</h2>
              <p className="mt-1 text-sm text-gray-500">
                Matokeo ya ukaguzi wa account yako
              </p>
            </div>

            <button
              type="button"
              onClick={runTests}
              disabled={testing}
              className="inline-flex items-center gap-2 rounded-xl bg-[#292622] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              <RefreshCw
                size={16}
                className={testing ? "animate-spin" : ""}
              />
              {testing ? "Inakagua..." : "Run Tests Again"}
            </button>
          </div>

          <div className="space-y-3">
            {tests.map((test) => (
              <ResultCard key={test.name} result={test} />
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-[#eadfce] bg-white p-5">
          <div className="flex items-center gap-3">
            <Database className="text-[#b77908]" size={22} />
            <h2 className="font-bold">Route Tests</h2>
          </div>

          <p className="mt-2 text-sm text-gray-500">
            Fungua kila route ili kutambua kama Next.js inaitambua.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {[
              ["/account", "Account Dashboard"],
              ["/orders", "Buyer Orders"],
              ["/account/wishlist", "Wishlist"],
              ["/seller", "Seller Center"],
            ].map(([path, label]) => (
              <Link
                key={path}
                href={path}
                className="flex items-center justify-between rounded-xl border border-gray-200 p-3 text-sm font-bold hover:bg-gray-50"
              >
                <span>{label}</span>
                <ExternalLink size={16} />
              </Link>
            ))}
          </div>
        </section>

        <footer className="mt-6 rounded-2xl bg-[#292622] p-5 text-sm text-white/80">
          <div className="flex items-center gap-2 font-bold text-white">
            <ShieldCheck size={19} />
            Diagnostic Information
          </div>

          <p className="mt-2">
            Ukaguzi huu unasoma data tu. Haufanyi mabadiliko kwenye
            orders, products, commission, payments au seller records.
          </p>

          <p className="mt-3 text-xs text-white/50">
            Last tested: {lastTested || "Not tested yet"}
          </p>
        </footer>
      </div>
    </main>
  );
}
