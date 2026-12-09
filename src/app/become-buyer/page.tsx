import { redirect } from "next/navigation";
import { requireSignedInUser } from "@/lib/access-control";
import BecomeBuyerClient from "./BecomeBuyerClient";

export default async function BecomeBuyerPage() {
  const context = await requireSignedInUser();
  if (context.buyerRoleActive) redirect("/account");
  return <BecomeBuyerClient />;
}
