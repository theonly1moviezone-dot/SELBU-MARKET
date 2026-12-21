import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { requireSignedInUser } from "@/lib/access-control";

async function AuthorizedAccount({ children }: { children: ReactNode }) {
  // Authentication uses request cookies and must stay outside prerendering.
  await connection();
  await requireSignedInUser();
  return <>{children}</>;
}

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center bg-[#fffaf4]">Inapakia akaunti...</main>}>
      <AuthorizedAccount>{children}</AuthorizedAccount>
    </Suspense>
  );
}
