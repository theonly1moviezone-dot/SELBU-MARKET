import type { ReactNode } from "react";
import { requireApprovedSeller } from "@/lib/access-control";

export default async function SellerLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireApprovedSeller();
  return <>{children}</>;
}
