import Link from "next/link";
import { requireMarketplaceAdmin } from "@/lib/access-control";

const baseModules = [
  {
    href: "/admin/products",
    title: "Product Moderation",
    description: "Kagua listings, moderation na uhalali wa bidhaa.",
  },
  {
    href: "/admin/services",
    title: "Services Management",
    description: "Simamia huduma zilizowasilishwa kwenye marketplace.",
  },
  {
    href: "/admin/cancellations",
    title: "Cancellations & Refunds",
    description: "Kagua maombi ya cancellation na hatua za refund.",
  },
];

export default async function PlatformAdminHomePage() {
  const access = await requireMarketplaceAdmin();
  const modules = [
    ...baseModules,
    ...(access.isPlatformSuperAdmin ? [{ href: "/admin/staff", title: "Staff & Permissions", description: "Simamia Customer Care staff na ruhusa zao." }] : []),
  ];

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-10 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="rounded-3xl bg-[#292622] p-7 text-white sm:p-10">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#f5b942]">SELBU MARKET · PLATFORM CONTROL</p>
          <h1 className="mt-3 text-3xl font-black sm:text-4xl">Administrator Dashboard</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-white/75">
            Karibu kwenye usimamizi wa SELBU MARKET. Chagua eneo la kazi unaloruhusiwa kusimamia.
            Mabadiliko yote yenye athari za kiutendaji yanathibitishwa na ruhusa za database.
          </p>
        </header>

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          {modules.map((module) => (
            <Link key={module.href} href={module.href}
              className="group rounded-2xl border border-[#e9e1d4] bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#e79508] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e79508]">
              <h2 className="text-lg font-black group-hover:text-[#bd7807]">{module.title}</h2>
              <p className="mt-2 text-sm leading-6 text-[#716a60]">{module.description}</p>
              <span className="mt-5 inline-flex text-sm font-bold text-[#bd7807]">Fungua sehemu <span aria-hidden="true" className="ml-2">→</span></span>
            </Link>
          ))}
        </section>

        <p className="mt-8 text-xs leading-5 text-[#827b72]">
          Huu ni ukurasa wa kuanzia tu. Ufikiaji wa kila sehemu na kila kitendo bado unadhibitiwa na server-side authorization na database permissions.
        </p>
      </div>
    </main>
  );
}
