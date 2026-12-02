"use client";

import Link from "next/link";
import { ArrowLeft, Mail, MessageCircle, Phone, Clock3 } from "lucide-react";

export default function CustomerCareContactPage() {
  const phone = process.env.NEXT_PUBLIC_CUSTOMER_CARE_PHONE || "";
  const email = process.env.NEXT_PUBLIC_CUSTOMER_CARE_EMAIL || "";
  const whatsapp = process.env.NEXT_PUBLIC_CUSTOMER_CARE_WHATSAPP || "";
  const hours = process.env.NEXT_PUBLIC_CUSTOMER_CARE_HOURS || "";
  const phoneHref = phone ? `tel:${phone.replace(/[^+0-9]/g, "")}` : "";
  const emailHref = email ? `mailto:${email}` : "";
  const whatsappHref = whatsapp ? `https://wa.me/${whatsapp.replace(/\D/g, "")}` : "";
  const contacts = [
    { title: "Piga simu", value: phone, href: phoneHref, action: "Call Now", icon: Phone },
    { title: "Barua pepe", value: email, href: emailHref, action: "Send Email", icon: Mail },
    { title: "WhatsApp", value: whatsapp, href: whatsappHref, action: "WhatsApp Chat", icon: MessageCircle },
  ];
  return <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]"><div className="mx-auto max-w-3xl">
    <Link href="/account/support" className="inline-flex items-center gap-2 text-sm font-bold text-[#8a6a3d]"><ArrowLeft size={16}/> Rudi Customer Care</Link>
    <header className="my-6 rounded-3xl bg-[#292622] p-7 text-white"><Phone className="text-[#f5b942]" size={32}/><p className="mt-4 text-xs font-bold tracking-widest text-[#f5b942]">CONTACT SELBU MARKET</p><h1 className="mt-2 text-3xl font-black">Wasiliana na Huduma kwa Wateja</h1><p className="mt-2 text-sm text-white/70">Tumia mawasiliano rasmi yaliyowekwa na SELBU MARKET.</p></header>
    <div className="grid gap-4 sm:grid-cols-2">{contacts.map((item)=>{const Icon=item.icon;return <section key={item.title} className="rounded-2xl border border-[#eee5d8] bg-white p-5"><Icon className="text-[#d98b00]" size={25}/><h2 className="mt-3 font-black">{item.title}</h2><p className="mt-1 break-all text-sm text-[#777168]">{item.value || "Haijawekwa kwenye configuration"}</p>{item.href ? <a href={item.href} target={item.title==="WhatsApp"?"_blank":undefined} rel={item.title==="WhatsApp"?"noreferrer":undefined} className="mt-4 inline-flex rounded-xl bg-[#e79508] px-4 py-2.5 text-sm font-bold text-white">{item.action}</a> : <span className="mt-4 inline-block text-xs font-semibold text-[#9a6500]">Button itawezeshwa baada ya kuweka environment variable.</span>}</section>})}</div>
    <section className="mt-4 rounded-2xl border border-[#eee5d8] bg-white p-5"><div className="flex items-center gap-2"><Clock3 className="text-[#d98b00]"/><h2 className="font-black">Muda wa kazi</h2></div><p className="mt-2 text-sm text-[#777168]">{hours || "Saa za kazi hazijawekwa kwenye configuration."}</p></section>
    <p className="mt-5 rounded-xl bg-amber-50 p-4 text-xs leading-5 text-amber-900">Hakuna namba, email au saa za kazi zilizobuniwa. Weka NEXT_PUBLIC_CUSTOMER_CARE_PHONE, NEXT_PUBLIC_CUSTOMER_CARE_EMAIL, NEXT_PUBLIC_CUSTOMER_CARE_WHATSAPP na NEXT_PUBLIC_CUSTOMER_CARE_HOURS kwenye environment variables ili viunganishwe.</p>
  </div></main>;
}
