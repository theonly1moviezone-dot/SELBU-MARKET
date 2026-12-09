import type { ReactNode } from "react";
import { requireMarketplaceAdmin } from "@/lib/access-control";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requirePlatformSuperAdmin();
  return <>{children}</>;
}
