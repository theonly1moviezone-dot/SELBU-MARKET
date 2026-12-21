import type { ReactNode } from "react";
import { requireApprovedSeller } from "@/lib/access-control";

// Seller pages read the authenticated Supabase session. Keep them request-time
// rendered so Supabase's session clock is never evaluated during prerendering.
export const dynamic = "force-dynamic";

export default async function SellerLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireApprovedSeller();
  return <>{children}</>;
}
