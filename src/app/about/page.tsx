import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BadgeCheck, BriefcaseBusiness, Compass, Handshake, Headphones, Search, ShieldCheck, ShoppingBag, Store } from "lucide-react";

export const metadata: Metadata = {
  title: "Kuhusu SELBU MARKET",
  description: "Jifunze kuhusu SELBU MARKET, soko la mtandaoni linalowaunganisha wanunuzi na wauzaji Tanzania.",
  alternates: { canonical: "/about" },
};

const buyerFeatures = [
  "Kuvinjari bidhaa na makundi mbalimbali.",
  "Kutafuta bidhaa na kulinganisha maelezo na bei.",
  "Kuweka bidhaa kwenye kikapu na kuendelea na mchakato wa oda.",
  "Kufuatilia oda na kupata msaada kupitia akaunti pale huduma hizo zinapopatikana.",
];
const sellerFeatures = [
  "Kuomba au kutumia nafasi ya muuzaji kulingana na hali ya akaunti.",
  "Kuweka na kusimamia matangazo ya bidhaa na huduma.",
  "Kusimamia oda, taarifa za mauzo na mipangilio ya biashara.",
  "Kuweka njia za malipo zinazopatikana kwenye mipangilio ya akaunti.",
];
const providerFeatures = [
  "Kutangaza huduma zako ili wateja waweze kuzigundua kwenye SELBU MARKET.",
  "Kuweka aina ya huduma, maelezo, eneo, picha, bei na muda wa huduma.",
  "Kupokea na kusimamia maombi ya booking kupitia eneo la mtoa huduma.",
  "Kujenga mwonekano wa biashara yako kwa wateja wanaotafuta huduma.",
];

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <section className="bg-[#292622] px-4 py-16 text-white sm:py-20">
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-black uppercase tracking-[.2em] text-[#f5b942]">Kuhusu sisi</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black tracking-tight sm:text-5xl">SELBU MARKET — soko lako la mtandaoni.</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/75">Jukwaa la kidijitali linalowaunganisha wanunuzi, wauzaji wa bidhaa na watoa huduma. Wateja wanaweza kutafuta bidhaa au huduma, huku wafanyabiashara na watoa huduma wakipata nafasi ya kujitangaza na kusimamia shughuli zao mtandaoni.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/shop" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#e79508] px-6 font-bold text-[#211f1c]">Gundua bidhaa <ArrowRight size={17}/></Link>
            <Link href="/sell" className="inline-flex min-h-12 items-center rounded-full border border-white/30 px-6 font-bold text-white hover:bg-white/10">Anza kuuza</Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
        <section className="grid gap-8 md:grid-cols-[1.1fr_.9fr] md:items-center">
          <div>
            <p className="text-xs font-black uppercase tracking-[.18em] text-[#b87913]">Utambulisho wetu</p>
            <h2 className="mt-3 text-3xl font-black">SELBU MARKET ni nini?</h2>
            <p className="mt-4 leading-7 text-[#665f55]">SELBU MARKET ni marketplace inayounganisha wanunuzi, wauzaji wa bidhaa na watoa huduma katika sehemu moja ya mtandaoni. Wageni wanaweza kugundua bidhaa na huduma zinazowekwa hadharani. Wauzaji huonyesha bidhaa zao, na watoa huduma huweka matangazo ya huduma ili wateja waweze kuyatafuta na kuomba booking.</p>
            <p className="mt-4 leading-7 text-[#665f55]">Lengo ni kurahisisha ugunduzi wa bidhaa, mawasiliano ya huduma kwa wateja na usimamizi wa shughuli za biashara kupitia uzoefu mmoja unaoweza kutumika kwenye simu, tablet na kompyuta.</p>
          </div>
          <div className="rounded-3xl border border-[#eee5d8] bg-white p-7 shadow-sm">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff1d8] text-[#bd7900]"><Compass size={25}/></div>
            <h3 className="mt-4 text-xl font-black">Dhamira yetu</h3>
            <p className="mt-2 leading-7 text-[#665f55]">Kujenga mazingira rahisi na yanayoeleweka ya kugundua bidhaa na kusimamia biashara mtandaoni.</p>
            <div className="mt-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#292622] text-[#f5b942]"><Handshake size={25}/></div>
            <h3 className="mt-4 text-xl font-black">Mwelekeo wetu</h3>
            <p className="mt-2 leading-7 text-[#665f55]">Kuendelea kuboresha upatikanaji wa soko, taarifa zilizo wazi na huduma kwa watumiaji.</p>
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-2xl font-black">Inatatua changamoto gani?</h2>
          <p className="mt-3 max-w-3xl leading-7 text-[#665f55]">Wanunuzi wanahitaji sehemu moja ya kutafuta bidhaa na huduma; wauzaji wanahitaji njia ya kuonyesha bidhaa na kusimamia oda; na watoa huduma wanahitaji nafasi ya kutangaza huduma zao na kupokea maombi ya booking. SELBU MARKET inalenga kuyaunganisha makundi haya kwenye jukwaa moja.</p>
        </section>

        <section className="mt-12 grid gap-5 md:grid-cols-2">
          <article className="rounded-3xl border border-[#eee5d8] bg-white p-7">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff1d8] text-[#bd7900]"><ShoppingBag size={25}/></div>
            <h2 className="mt-4 text-2xl font-black">Kwa wanunuzi</h2>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-[#665f55]">{buyerFeatures.map((item)=><li key={item} className="flex gap-2"><BadgeCheck size={18} className="mt-1 shrink-0 text-[#bd7900]"/><span>{item}</span></li>)}</ul>
            <Link href="/shop" className="mt-6 inline-flex items-center gap-2 font-bold text-[#a66a00]">Tazama bidhaa <ArrowRight size={16}/></Link>
          </article>
          <article className="rounded-3xl border border-[#eee5d8] bg-white p-7">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#292622] text-[#f5b942]"><Store size={25}/></div>
            <h2 className="mt-4 text-2xl font-black">Kwa wauzaji</h2>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-[#665f55]">{sellerFeatures.map((item)=><li key={item} className="flex gap-2"><BadgeCheck size={18} className="mt-1 shrink-0 text-[#bd7900]"/><span>{item}</span></li>)}</ul>
            <Link href="/sell" className="mt-6 inline-flex items-center gap-2 font-bold text-[#a66a00]">Jifunze kuuza <ArrowRight size={16}/></Link>
          </article>
        </section>

        <section className="mt-6 grid gap-5 md:grid-cols-2">
          <article className="rounded-3xl border border-[#eee5d8] bg-white p-7 sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff1d8] text-[#bd7900]"><Search size={25}/></div>
            <h2 className="mt-4 text-2xl font-black">Kwa wanaotafuta huduma</h2>
            <p className="mt-3 leading-7 text-[#665f55]">Unahitaji mpiga picha, fundi, mtaalamu wa urembo, usafiri, ushauri au huduma nyingine? Tembelea sehemu ya huduma, tafuta watoa huduma kulingana na aina na eneo, kagua maelezo na bei, kisha tuma ombi la booking pale huduma inapopatikana.</p>
            <Link href="/services" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#e79508] px-5 font-bold text-[#211f1c] hover:bg-[#d48600] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292622]">Tafuta huduma <ArrowRight size={16}/></Link>
          </article>
          <article className="rounded-3xl border border-[#eee5d8] bg-white p-7 sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#292622] text-[#f5b942]"><BriefcaseBusiness size={25}/></div>
            <h2 className="mt-4 text-2xl font-black">Kwa watoa huduma</h2>
            <p className="mt-3 leading-7 text-[#665f55]">Watoa huduma ni sehemu muhimu ya SELBU MARKET, sawa na wauzaji wa bidhaa. Kama unatoa huduma ya upigaji picha, urembo, matengenezo, usafiri, ushauri au huduma nyingine, unaweza kuitangaza ili watu wanaoihitaji wakupate. Una nafasi ya kuweka maelezo, eneo, picha na bei, kisha kusimamia maombi ya booking.</p>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-[#665f55]">{providerFeatures.map((item)=><li key={item} className="flex gap-2"><BadgeCheck size={18} className="mt-1 shrink-0 text-[#bd7900]"/><span>{item}</span></li>)}</ul>
            <Link href="/seller/services" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#292622] px-5 font-bold !text-white [&_svg]:!text-white hover:bg-[#403b34] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e79508]">Tangaza huduma zako <ArrowRight size={16}/></Link>
            <p className="mt-3 text-xs leading-5 text-[#665f55]">Ingia kwenye akaunti yako ili kuweka na kusimamia matangazo ya huduma.</p>
          </article>
        </section>

        <section className="mt-14 rounded-3xl bg-[#f2eadf] p-7 sm:p-9">
          <div className="flex items-center gap-3"><ShieldCheck className="text-[#a66a00]" size={27}/><h2 className="text-2xl font-black">Uwazi, faragha na mchakato wa oda</h2></div>
          <p className="mt-4 leading-7 text-[#665f55]">Taarifa za oda na akaunti zinapatikana kupitia maeneo yaliyolindwa ya akaunti husika. Wageni wanaweza kuona taarifa za umma pekee. Mchakato wa malipo, uthibitisho na hatua za oda hutegemea chaguo na hali zinazoonyeshwa kwenye checkout na akaunti; usichukulie ukurasa huu kama uthibitisho kwamba kila njia ya malipo au huduma ya malipo ya moja kwa moja imewezeshwa.</p>
          <p className="mt-3 leading-7 text-[#665f55]">Kwa msaada au maelezo kuhusu matumizi ya jukwaa, tembelea Help. Soma masharti na maelekezo yanayoonyeshwa kwenye huduma husika kabla ya kufanya muamala.</p>
          <Link href="/help" className="mt-5 inline-flex items-center gap-2 font-bold text-[#a66a00]">Tembelea Help <ArrowRight size={16}/></Link>
        </section>

        <section className="mt-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff1d8] text-[#bd7900]"><Headphones size={25}/></div>
          <h2 className="mt-4 text-2xl font-black">Tunahitaji kukusaidia?</h2>
          <p className="mx-auto mt-2 max-w-xl leading-7 text-[#665f55]">Angalia njia za mawasiliano ya Customer Care au fungua akaunti yako ili kupata msaada unaohusiana na oda na taarifa zako binafsi.</p>
          <Link href="/help" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#292622] px-6 font-bold !text-white [&_svg]:!text-white">Pata msaada <ArrowRight size={17}/></Link>
        </section>
      </div>
    </main>
  );
}
