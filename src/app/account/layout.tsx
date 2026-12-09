import type { ReactNode } from "react";
import { requireBuyerRole } from "@/lib/access-control";

export default async function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireSignedInUser();
  return <>{children}</>;
}
