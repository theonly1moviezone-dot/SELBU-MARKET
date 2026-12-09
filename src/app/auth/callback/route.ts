import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
  }

  // Buyer activation is self-service and grants buyer permissions only.
  // The callback parameter can never grant seller, staff, or administrator access.
  const requestedMode = url.searchParams.get("account_type");
  if (requestedMode === "buyer" || requestedMode === "both") {
    const { error: roleError } = await supabase.rpc("account_enable_buyer_v1");
    if (roleError) {
      console.error("SELBU BUYER ROLE ACTIVATION ERROR:", roleError.message);
      return NextResponse.redirect(new URL("/login?error=account_setup", url.origin));
    }
  }

  // Seller access is still granted only by the database seller-approval trigger.
  if (requestedMode === "seller" || requestedMode === "both") {
    return NextResponse.redirect(new URL("/sell", url.origin));
  }
  return NextResponse.redirect(new URL("/auth/continue", url.origin));
}
