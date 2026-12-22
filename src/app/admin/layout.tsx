import type { ReactNode } from "react";
import { connection } from "next/server";
import { requirePlatformSuperAdmin } from "@/lib/access-control";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Keep identity-dependent authorization out of prerendering.
  await connection();
  await requirePlatformSuperAdmin();
  return <>{children}</>;
}
