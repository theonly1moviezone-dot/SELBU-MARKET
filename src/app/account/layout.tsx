import type { ReactNode } from "react";
import { requireSignedInUser } from "@/lib/access-control";

// Account pages depend on the current user's Supabase session and must be
// rendered per request rather than statically prerendered.
export const dynamic = "force-dynamic";

export default async function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireSignedInUser();
  return <>{children}</>;
}
