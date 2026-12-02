
"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  ClipboardList,
  MessageCircle,
  Phone,
  ShoppingBag,
  Truck,
  CreditCard,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";

const topics = [
  {
    href: "/orders",
    title: "Oda na ufuatiliaji",
    text: "Angalia oda zako na hatua ya usafirishaji.",
    icon: ShoppingBag,
  },
  {
    href: "/account/payments",
    title: "Changamoto za malipo",
    text: "Soma taarifa kuhusu payment system na historia ya malipo.",
    icon: CreditCard,
  },
  {
    href: "/account/addresses",
    title: "Delivery na anwani",
    text: "Angalia na simamia taarifa za kupokea bidhaa.",
    icon: Truck,
  },
  {
    href: "/account/profile",
    title: "Akaunti yangu",
    text: "Taarifa binafsi na mipangilio ya wasifu.",
    icon: UserRound,
  },
];

export default function AccountSupportPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4] text-sm text-[#777168]">
        Inapakia...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#8a6a3d] hover:text-[#bd7900]"
        >
          <ArrowLeft size={16} />
          Rudi kwenye akaunti
        </Link>

        <section className="mt-6 rounded-3xl bg-[#292622] p-7 text-white sm:p-9">
          <MessageCircle
            className="mb-4 text-[#f5b942]"
            size={34}
          />

          <p className="text-xs font-bold uppercase tracking-widest text-[#f5b942]">
            SELBU MARKET CUSTOMER CARE
          </p>

          <h1 className="mt-2 text-3xl font-black">
            Huduma kwa Wateja
          </h1>

          <p className="mt-3 max-w-xl text-sm leading-6 text-white/70">
            Chagua njia ya msaada kulingana na unachohitaji.
            Unaweza kuzungumza na SELBU AI au kufungua sehemu
            husika ya akaunti yako.
          </p>
        </section>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <Link
            href="/account/support/request"
            className="group rounded-2xl border border-[#eee5d8] bg-white p-5 transition hover:-translate-y-1 hover:border-[#e79508] hover:shadow-md"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]">
              <ClipboardList size={25} />
            </div>

            <h2 className="mt-4 text-lg font-black">
              Tuma Ombi la Msaada
            </h2>

            <p className="mt-2 text-sm leading-6 text-[#777168]">
              Eleza tatizo lako kuhusu oda, malipo, delivery,
              bidhaa au akaunti.
            </p>

            <span className="mt-4 inline-flex text-sm font-bold text-[#bd7900]">
              Fungua fomu →
            </span>
          </Link>

          <Link
            href="/account/support/ai"
            className="group rounded-2xl border border-[#eee5d8] bg-white p-5 transition hover:-translate-y-1 hover:border-[#e79508] hover:shadow-md"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#292622] text-[#f5b942]">
              <Bot size={25} />
            </div>

            <h2 className="mt-4 text-lg font-black">
              AI Assistance
            </h2>

            <p className="mt-2 text-sm leading-6 text-[#777168]">
              Fungua mazungumzo ya SELBU AI kwenye ukurasa mzima.
            </p>

            <span className="mt-4 inline-flex text-sm font-bold text-[#bd7900]">
              Anza mazungumzo →
            </span>
          </Link>

          <Link
            href="/account/support/contact"
            className="group rounded-2xl border border-[#eee5d8] bg-white p-5 transition hover:-translate-y-1 hover:border-[#e79508] hover:shadow-md"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]">
              <Phone size={25} />
            </div>

            <h2 className="mt-4 text-lg font-black">
              Wasiliana Nasi
            </h2>

            <p className="mt-2 text-sm leading-6 text-[#777168]">
              Angalia njia rasmi za kuwasiliana na timu ya
              SELBU MARKET.
            </p>

            <span className="mt-4 inline-flex text-sm font-bold text-[#bd7900]">
              Maelezo ya mawasiliano →
            </span>
          </Link>
        </div>

        <section className="mt-8">
          <h2 className="text-xl font-black">
            Msaada wa haraka
          </h2>

          <p className="mt-1 text-sm text-[#777168]">
            Fungua sehemu husika bila kurudia maelezo yako.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {topics.map((topic) => {
              const Icon = topic.icon;

              return (
                <Link
                  key={topic.href}
                  href={topic.href}
                  className="flex items-center gap-3 rounded-xl border border-[#eee5d8] bg-white p-4 hover:border-[#e79508]"
                >
                  <Icon
                    className="shrink-0 text-[#d98b00]"
                    size={21}
                  />

                  <div>
                    <p className="font-bold">
                      {topic.title}
                    </p>

                    <p className="mt-1 text-xs text-[#777168]">
                      {topic.text}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {user && (
          <p className="mt-7 text-center text-xs text-[#a39b90]">
            Umeingia kama {user.email}
          </p>
        )}
      </div>
    </main>
  );
}
