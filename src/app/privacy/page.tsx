import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Sera ya Faragha | SELBU MARKET",
  description: "Sera ya faragha ya SELBU MARKET: namna taarifa zinavyotumika, kulindwa na kusimamiwa.",
  alternates: { canonical: "/privacy" },
  robots: { index: true, follow: true },
};

const sections = [
  {
    title: "1. Taarifa tunazoweza kupokea",
    body: "Unapotumia SELBU MARKET, unaweza kutoa taarifa za akaunti kama jina, barua pepe na namba ya simu; taarifa za biashara au huduma unazotangaza; taarifa zinazohitajika kushughulikia oda au booking; pamoja na ujumbe unaotuma kwa Customer Care. Taarifa zinazohitajika hutegemea kipengele unachotumia.",
  },
  {
    title: "2. Jinsi tunavyotumia taarifa",
    body: "Taarifa hutumika kuunda na kusimamia akaunti, kuonyesha matangazo uliyochapisha, kushughulikia oda na maombi ya huduma, kutoa msaada, kuboresha uendeshaji wa marketplace, kuzuia matumizi mabaya na kutimiza wajibu unaotumika kisheria.",
  },
  {
    title: "3. Taarifa zinazoonekana hadharani",
    body: "Bidhaa, bei, picha, maelezo ya huduma na taarifa nyingine unazochagua kuchapisha zinaweza kuonekana kwa wageni na watumiaji wengine. Usichapishe taarifa binafsi ambazo hutaki zionekane hadharani. Taarifa za akaunti, oda na mawasiliano ya faragha hazipaswi kuchukuliwa kuwa sehemu ya tangazo la umma.",
  },
  {
    title: "4. Kushirikisha taarifa inapohitajika",
    body: "Baadhi ya taarifa zinaweza kuhitajika kwa upande mwingine wa shughuli, kwa mfano muuzaji au mtoa huduma anayehusika na oda au booking. Taarifa zinaweza pia kuchakatwa na watoa huduma wa kiufundi wanaowezesha tovuti, hifadhidata, mawasiliano au malipo pale huduma hizo zinapotumika. Hatutoi ahadi kwamba kila njia ya malipo au muunganisho wa nje inapatikana kila wakati.",
  },
  {
    title: "5. Usalama na faragha ya akaunti",
    body: "Tunatumia udhibiti wa ufikiaji na hatua za kiufundi zinazopatikana kwenye mfumo ili kusaidia kulinda taarifa. Hata hivyo, hakuna huduma ya mtandaoni inayoweza kuhakikishiwa usalama usiokuwa na hatari kabisa. Linda nenosiri lako, toka kwenye akaunti kwenye kifaa cha pamoja, na usimpe mtu mwingine taarifa zako za kuingia.",
  },
  {
    title: "6. Chaguo na maombi yako",
    body: "Unaweza kupitia na kusasisha baadhi ya taarifa kupitia mipangilio ya akaunti. Kwa swali, ombi la kusahihisha taarifa au suala la faragha, wasiliana na Customer Care kupitia ukurasa wa Help. Tunaweza kuhitaji kuthibitisha utambulisho wako kabla ya kushughulikia ombi linalohusu akaunti.",
  },
  {
    title: "7. Viungo vya tovuti nyingine",
    body: "SELBU MARKET inaweza kuwa na viungo vinavyoelekeza kwenye tovuti au huduma za watu wengine. Huduma hizo zina sera na taratibu zao za faragha; soma masharti yao kabla ya kutoa taarifa zako.",
  },
  {
    title: "8. Mabadiliko ya sera hii",
    body: "Sera hii inaweza kusasishwa kadiri vipengele na taratibu za SELBU MARKET zinavyobadilika. Toleo linaloonyeshwa kwenye ukurasa huu ndilo la kusoma wakati unapotumia tovuti. Tafadhali kagua ukurasa huu mara kwa mara.",
  },
];

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <header className="bg-[#292622] px-4 py-12 text-white sm:py-16">
        <div className="mx-auto max-w-5xl">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-white/80 transition hover:text-white">
            <ArrowLeft size={16} /> Rudi mwanzo
          </Link>
          <div className="mt-7 flex items-center gap-3 text-[#f5b942]">
            <ShieldCheck size={25} />
            <p className="text-xs font-black uppercase tracking-[.2em]">SELBU MARKET · FARAGHA</p>
          </div>
          <h1 className="mt-3 text-4xl font-black sm:text-5xl">Sera ya Faragha</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-white/85">
            Tunathamini faragha yako. Ukurasa huu unaeleza kwa lugha rahisi aina za taarifa zinazoweza kutumika unapovinjari, kununua, kuuza au kutafuta huduma kupitia SELBU MARKET.
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
        <section className="mb-8 flex items-start gap-4 rounded-2xl border border-[#eadcc9] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fff1d8] text-[#a66a00]">
            <LockKeyhole size={22} />
          </div>
          <div>
            <h2 className="font-black">Tumia taarifa zako kwa uangalifu</h2>
            <p className="mt-1 text-sm leading-6 text-[#665f55]">
              Taarifa unazoweka kwenye matangazo zinaweza kuonekana hadharani. Tumia sehemu za akaunti kwa taarifa binafsi na usiwahi kushiriki nenosiri au misimbo ya uthibitisho.
            </p>
          </div>
        </section>

        <div className="space-y-4">
          {sections.map((section) => (
            <section key={section.title} className="rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm sm:p-7">
              <h2 className="text-lg font-black text-[#292622] sm:text-xl">{section.title}</h2>
              <p className="mt-3 text-sm leading-7 text-[#514b43] sm:text-base">{section.body}</p>
            </section>
          ))}
        </div>

        <section className="mt-8 rounded-3xl bg-[#f2eadf] p-6 sm:p-8">
          <h2 className="text-xl font-black">Una swali kuhusu faragha yako?</h2>
          <p className="mt-2 text-sm leading-7 text-[#514b43]">
            Wasiliana na timu ya SELBU MARKET kupitia ukurasa rasmi wa msaada. Kwa masuala yanayohusu akaunti yako, ingia kwanza ili tuweze kukuelekeza kwenye njia salama ya msaada.
          </p>
          <Link href="/help" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#292622] px-5 font-bold !text-white transition hover:bg-[#403b34] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e79508]">
            Tembelea Help <ArrowRight size={16} />
          </Link>
        </section>
      </div>
    </main>
  );
}
