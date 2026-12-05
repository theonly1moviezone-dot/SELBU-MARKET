import { requirePlatformSuperAdmin } from "@/lib/access-control";
import StaffManagementClient from "./StaffManagementClient";

export const dynamic = "force-dynamic";

export default async function StaffManagementPage() {
  await requirePlatformSuperAdmin();

  return (
    <main className="min-h-screen bg-[#faf9f6] px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#c27a00]">SELBU MARKET · PLATFORM CONTROL</p>
          <h1 className="mt-2 text-3xl font-black text-[#292622]">Staff & Permissions</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#716a60]">Simamia ruhusa za Customer Care kwa kiwango cha chini kinachohitajika. Mabadiliko yote yanathibitishwa na database na kurekodiwa kwenye audit log.</p>
        </div>
        <StaffManagementClient />
      </div>
    </main>
  );
}
