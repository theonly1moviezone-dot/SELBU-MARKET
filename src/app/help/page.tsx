import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Clock3, Mail, MessageCircle, Phone, ShieldCheck, UserRound } from "lucide-react";

export const metadata: Metadata = {
  title: "Help | SELBU MARKET Customer Care",
  description: "Pata maelekezo na njia rasmi za kuwasiliana na SELBU MARKET Customer Care.",
  alternates: { canonical: "/help" },
};

export default function PublicHelpPage() {
  const phone = process.env.NEXT_PUBLIC_CUSTOMER_CARE_PHONE || "";
  const email = process.env.NEXT_PUBLIC_CUSTOMER_CARE_EMAIL || "";
  const whatsapp = process.env.NEXT_PUBLIC_CUSTOMER_CARE_WHATSAPP || "";
  const hours = process.env.NEXT_PUBLIC_CUSTOMER_CARE_HOURS || "";
  const contacts = [
    { title: "Simu", value: phone, href: phone ? `tel:${phone.replace(/[^+0-9]/g, "")}` : "", action: "Piga simu", icon: Phone },
    { title: "Barua pepe", value: email, href: email ? `mailto:${email}` : "", action: "Tuma email", icon: Mail },
    { title: "WhatsApp", value: whatsapp, href: whatsapp ? `https://wa.me/${whatsapp.replace(/\D/g, "")}` : "", action: "Fungua WhatsApp", icon: MessageCircle },
  ];
  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <header className="bg-[#292622] px-4 py-14 text-white sm:py-16">
        <div className="mx-auto max-w-5xl">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-white/70 hover:text-white"><ArrowLeft size={16}/> Rudi mwanzo</Link>
          <p className="mt-7 text-xs font-black uppercase tracking-[.2em] text-[#f5b942]">SELBU MARKET CUSTOMER CARE</p>
          <h1 className="mt-3 text-4xl font-black sm:text-5xl">Tuko hapa kukusaidia.</h1>
          <p className="mt-4 max-w-2xl leading-7 text-white/75">Ukurasa huu uko wazi kwa wageni wote. Unaweza kupata maelekezo ya jumla na kuchagua njia ya mawasiliano bila kuingia kwenye akaunti.</p>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
        <section>
          <h2 className="text-2xl font-black">Wasiliana nasi</h2>
          <p className="mt-2 text-sm leading-6 text-[#71695f]">Chagua njia inayokufaa. Maelezo ya mawasiliano yanaonyeshwa pale tu yanapowekwa rasmi kwenye configuration ya tovuti.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {contacts.map((item)=>{const Icon=item.icon;return <article key={item.title} className="rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fff1d8] text-[#bd7900]"><Icon size={22}/></div><h3 className="mt-4 font-black">{item.title}</h3><p className="mt-1 min-h-10 break-all text-sm text-[#71695f]">{item.value || "Haijawekwa kwa sasa"}</p>{item.href ? <a href={item.href} target={item.title==="WhatsApp"?"_blank":undefined} rel={item.title==="WhatsApp"?"noreferrer":undefined} className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-[#e79508] px-4 text-sm font-bold text-[#211f1c]">{item.action}</a> : <span className="mt-4 inline-block text-xs font-semibold text-[#8b8174]">Njia hii bado haijawezeshwa.</span>}</article>})}
          </div>
        </section>
        <section className="mt-5 flex items-start gap-3 rounded-2xl border border-[#eee5d8] bg-white p-5">
          <Clock3 className="mt-1 shrink-0 text-[#bd7900]" size={22}/>
          <div><h2 className="font-black">Muda wa huduma</h2><p className="mt-1 text-sm leading-6 text-[#71695f]">{hours || "Saa za kazi hazijawekwa kwa sasa. Tafadhali tumia njia ya mawasiliano iliyooneshwa kama inapatikana."}</p></div>
        </section>
        <section className="mt-8 rounded-3xl bg-[#f2eadf] p-6 sm:p-8">
          <div className="flex items-center gap-3"><ShieldCheck className="text-[#a66a00]" size={25}/><h2 className="text-xl font-black">Msaada unaohusiana na akaunti</h2></div>
          <p className="mt-3 text-sm leading-6 text-[#665f55]">Taarifa za oda, miamala, historia ya malalamiko na maelezo binafsi ni za akaunti husika. Kwa usalama, vipengele hivyo havionyeshwi kwa wageni. Ingia kwenye akaunti yako ili kupata msaada unaohusiana na shughuli zako.</p>
          <Link href="/login?next=%2Faccount%2Fsupport" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#292622] px-5 font-bold !text-white [&_svg]:!text-white hover:bg-[#403b34] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e79508]"><UserRound size={17}/> Ingia kupata msaada wa akaunti <ArrowRight size={16}/></Link>
        </section>
        <p className="mt-8 text-center text-xs leading-5 text-[#8b8174]">SELBU MARKET haitakuomba ushiriki nenosiri lako kupitia simu, email au WhatsApp.</p>
        <div className="mt-6 text-center"><Link href="/about" className="text-sm font-bold text-[#a66a00] hover:underline">Kuhusu SELBU MARKET</Link></div>
      </div>
    </main>
  );
}
