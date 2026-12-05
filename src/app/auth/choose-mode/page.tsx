import { redirect } from "next/navigation";
import { requireSignedInUser } from "@/lib/access-control";
import AccountModeChoiceClient from "./AccountModeChoiceClient";

export default async function ChooseAccountModePage() {
  const context = await requireSignedInUser();
  if (context.preferredMode !== "both") redirect("/account");

  return <AccountModeChoiceClient sellerApproved={context.sellerStatus === "approved"} />;
}
