import Link from "next/link";

export default function AccountAccessUnavailablePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffaf4] px-4 py-10 text-[#292622]">
      <section className="w-full max-w-xl rounded-3xl border border-[#e9e1d4] bg-white p-7 shadow-sm sm:p-9">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#bd7807]">SELBU MARKET · ACCOUNT SECURITY</p>
        <h1 className="mt-3 text-2xl font-black sm:text-3xl">Uthibitishaji wa ruhusa haupatikani kwa sasa</h1>
        <p className="mt-4 text-sm leading-7 text-[#716a60]">
          Session yako inaweza kuwa bado halali. Hata hivyo, SELBU haijaweza kuthibitisha aina na ruhusa za akaunti yako kwa sasa.
          Kwa usalama, sehemu binafsi za akaunti zimefungwa kwa muda. Hujatakiwa kujisajili au kutengeneza akaunti nyingine.
        </p>
        <p className="mt-3 text-sm leading-7 text-[#716a60]">
          Jaribu tena baada ya muda mfupi au wasiliana na Customer Care ikiwa tatizo litaendelea.
        </p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row">
          <Link href="/auth/continue" className="inline-flex items-center justify-center rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white hover:bg-[#cf8100]">
            Jaribu kuthibitisha tena
          </Link>
          <Link href="/" className="inline-flex items-center justify-center rounded-xl border border-[#e9e1d4] px-5 py-3 text-sm font-bold text-[#514b43] hover:border-[#e79508]">
            Rudi Marketplace
          </Link>
        </div>
      </section>
    </main>
  );
}
