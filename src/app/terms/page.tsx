import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, FileText } from "lucide-react";

export const metadata: Metadata = {
  title: "Masharti ya Matumizi | SELBU MARKET",
  description: "Masharti ya matumizi ya SELBU MARKET.",
  alternates: { canonical: "/terms" },
};

const sections = [
  ["1. Kukubali masharti", "Kwa kutumia SELBU MARKET, unakubali kufuata masharti haya, Sera ya Faragha na maelekezo yanayoonyeshwa kwenye huduma na muamala husika."],
  ["2. Akaunti na usalama", "Toa taarifa sahihi na linda nenosiri, PIN na misimbo ya uthibitisho. Usishiriki taarifa za kuingia na mtu mwingine. Wasiliana na Customer Care kupitia Help ukiona akaunti imetumiwa bila ruhusa."],
  ["3. Wanunuzi", "Kagua maelezo, picha, bei, kiasi na masharti ya delivery kabla ya kuthibitisha oda. Tumia taarifa sahihi za mawasiliano na thibitisha kupokea bidhaa baada ya kuipokea. Usitoe PIN ya uthibitisho kwa mtu mwingine."],
  ["4. Wauzaji na watoa huduma", "Weka bidhaa au huduma unazoweza kutoa kisheria. Maelezo, picha, bei, stock, eneo na upatikanaji viwe sahihi. Timiza oda au booking ulizokubali na heshimu taratibu za jukwaa."],
  ["5. Matangazo na matumizi yasiyoruhusiwa", "Usichapishe bidhaa bandia, maudhui ya udanganyifu, taarifa za mtu mwingine bila ruhusa au maudhui yanayokiuka haki za wengine. Usitumie jukwaa kufanya utapeli, kuvuruga mfumo au kuingilia akaunti za wengine."],
  ["6. Oda, malipo, delivery na marejesho", "Fuata hali na hatua zinazoonyeshwa kwenye oda. Malipo, cancellation, refund, delivery na payout hutegemea hali ya muamala na masharti yanayoonyeshwa ndani ya SELBU MARKET. Hakiki hali ya malipo ndani ya akaunti; picha ya risiti pekee si uthibitisho wa mwisho."],
  ["7. Ukaguzi na hatua za akaunti", "SELBU MARKET inaweza kukagua matangazo na taarifa ili kulinda watumiaji. Akaunti au matangazo yanaweza kuhitaji uthibitisho, kuzuiwa au kusimamishwa pale panapokuwa na dalili za ukiukaji au hatari ya usalama. Unaweza kuwasilisha swali au malalamiko kupitia Help."],
  ["8. Mabadiliko", "Masharti yanaweza kusasishwa kadiri huduma zinavyobadilika. Kagua ukurasa huu pamoja na maelekezo ya huduma kabla ya kufanya muamala muhimu."],
];

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <header className="bg-[#292622] px-4 py-12 text-white sm:py-16">
        <div className="mx-auto max-w-5xl">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-white/80 hover:text-white">
            <ArrowLeft size={16} /> Rudi mwanzo
          </Link>
          <div className="mt-7 flex items-center gap-3 text-[#f5b942]">
            <FileText size={25} />
            <p className="text-xs font-black uppercase tracking-[.2em]">SELBU MARKET · MATUMIZI</p>
          </div>
          <h1 className="mt-3 text-4xl font-black sm:text-5xl">Masharti ya Matumizi</h1>
          <p className="mt-4 max-w-2xl leading-7 text-white/85">Mwongozo wa msingi kwa wanunuzi, wauzaji na watoa huduma wanapotumia SELBU MARKET.</p>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
        <div className="mb-8 rounded-2xl border border-[#eadcc9] bg-white p-5">
          <h2 className="font-black">Tumia jukwaa kwa uaminifu na usalama</h2>
          <p className="mt-2 text-sm leading-6 text-[#665f55]">Hakiki taarifa za bidhaa, huduma, oda na malipo. SELBU haitakuomba ushiriki nenosiri, PIN au msimbo wa uthibitisho na mtu mwingine.</p>
        </div>
        <div className="space-y-4">
          {sections.map(([title, body]) => (
            <section key={title} className="rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm sm:p-7">
              <h2 className="text-lg font-black sm:text-xl">{title}</h2>
              <p className="mt-3 text-sm leading-7 text-[#514b43] sm:text-base">{body}</p>
            </section>
          ))}
        </div>
        <section className="mt-8 rounded-3xl bg-[#f2eadf] p-6 sm:p-8">
          <h2 className="text-xl font-black">Unahitaji msaada?</h2>
          <p className="mt-2 text-sm leading-7 text-[#514b43]">Kwa swali kuhusu akaunti, oda, malipo au matumizi ya jukwaa, tembelea Help.</p>
          <Link href="/help" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#292622] px-5 font-bold !text-white hover:bg-[#403b34]">
            Tembelea Help <ArrowRight size={16} />
          </Link>
        </section>
      </div>
    </main>
  );
}
