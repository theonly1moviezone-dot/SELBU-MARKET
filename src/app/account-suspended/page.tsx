import Link from "next/link";

// This authenticated route intentionally waits for the request cookie/session.
export const instant = false;
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { redirect } from "next/navigation";

export default async function SuspendedAccountPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffaf4] px-4 py-12">
      <section className="w-full max-w-lg rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-2xl" aria-hidden="true">!</div>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-amber-700">SELBU MARKET ACCOUNT SECURITY</p>
        <h1 className="mt-3 text-2xl font-black text-[#292622]">Akaunti imesitishwa kwa muda</h1>
        <p className="mt-3 text-sm leading-7 text-[#6d665d]">
          Kwa sasa huwezi kutumia huduma zinazohitaji akaunti hii. Tafadhali wasiliana na Customer Care kwa msaada na ufafanuzi.
        </p>
        <Link href="/" className="mt-6 inline-flex rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white hover:bg-[#cf8100]">
          Rudi kwenye ukurasa wa mwanzo
        </Link>
      </section>
    </main>
  );
}
