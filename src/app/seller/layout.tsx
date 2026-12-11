import type { ReactNode } from "react";
import { requireApprovedSeller } from "@/lib/access-control";

export default async function SellerLayout({
  children,
}: {
  children: ReactNode;
}) {
  const context = await requireApprovedSeller();
  const isSuperAdminPreview =
    context.isPlatformSuperAdmin &&
    (context.sellerStatus !== "approved" || !context.sellerRoleActive);

  return (
    <>
      {isSuperAdminPreview ? (
        <div
          role="status"
          className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950"
        >
          Super Admin preview — read-only. Unaweza kukagua Seller Centre, lakini
          vitendo vya Seller bado vinahitaji akaunti ya Seller iliyoidhinishwa.
        </div>
      ) : null}
      {children}
    </>
  );
}
