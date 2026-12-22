import type { ReactNode } from "react";
import { requireBuyerRole } from "@/lib/access-control";
export default async function RecentlyViewedLayout({ children }: { children: ReactNode }) {
  await requireBuyerRole();
  return <>{children}</>;
}
