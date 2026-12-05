import type { ReactNode } from "react";
import { requirePlatformSuperAdmin } from "@/lib/access-control";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requirePlatformSuperAdmin();
  return <>{children}</>;
}
