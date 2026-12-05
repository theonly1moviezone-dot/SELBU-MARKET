import type { ReactNode } from "react";
import { requireCustomerCareStaff } from "@/lib/access-control";

export default async function CustomerCareDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireCustomerCareStaff();
  return <>{children}</>;
}
