"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function SellerLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function verifySeller() {
      try {
        setChecking(true);
        setError("");

        let authResult = await supabase.auth.getUser();

        // An expired access token may still have a valid refresh token.
        // Refresh once before treating the session as invalid.
        if (authResult.error && /expired|invalid jwt|signature|token/i.test(authResult.error.message)) {
          const refreshed = await supabase.auth.refreshSession();
          if (refreshed.error || !refreshed.data.user) {
            await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
            router.replace("/login?reason=session_expired");
            return;
          }
          authResult = await supabase.auth.getUser();
        }

        if (authResult.error) {
          const message = authResult.error.message;
          if (/expired|invalid jwt|signature|token/i.test(message)) {
            await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
            router.replace("/login?reason=session_expired");
            return;
          }
          throw authResult.error;
        }

        const user = authResult.data.user;
        if (!user) {
          router.replace("/login");
          return;
        }

        // Developer preview: allow signed-in developers to inspect the seller UI
        // only on a local development server. Production still requires approval.
        if (process.env.NODE_ENV === "development") {
          if (active) setChecking(false);
          return;
        }

        const { data: application, error: applicationError } =
          await supabase
            .from("seller_applications")
            .select("status")
            .eq("user_id", user.id)
            .maybeSingle();

        if (applicationError) throw applicationError;

        if (!application || application.status !== "approved") {
          router.replace("/sell");
          return;
        }

        if (active) {
          setChecking(false);
        }
      } catch (err) {
        console.error("Seller verification error:", err);

        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Imeshindikana kuthibitisha akaunti yako."
          );
          setChecking(false);
        }
      }
    }

    verifySeller();

    return () => {
      active = false;
    };
  }, [router]);

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf9f6] p-6">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#e8e1d6] border-t-[#f39800]" />
          <p className="mt-4 text-sm font-medium text-gray-600">
            Tunathibitisha ruhusa za muuzaji...
          </p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf9f6] p-6">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-gray-900">
            Imeshindikana kuthibitisha akaunti
          </h1>
          <p className="mt-3 break-words text-sm text-gray-600">
            {error}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-[#f39800] px-5 py-3 text-sm font-semibold text-white hover:bg-[#dc8800]"
          >
            Jaribu tena
          </button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
