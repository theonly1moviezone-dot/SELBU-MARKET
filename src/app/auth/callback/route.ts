import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const requestedNext = url.searchParams.get("next");
  const safeNext = requestedNext && requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : null;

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
  } else if (!requestedMode && data.user.user_metadata?.account_type !== "seller") {
    // A brand-new Google sign-in (not an explicit Seller registration) defaults
    // to Buyer. Existing Seller-only accounts already have a Seller role and
    // therefore do not receive buyer permissions from this login callback.
    const { data: accountAccess, error: accessError } = await supabase.rpc("account_my_access_v1");
    if (accessError || !accountAccess) {
      return NextResponse.redirect(new URL("/login?error=account_setup", url.origin));
    }
    const access = accountAccess as { roles?: unknown };
    if (!Array.isArray(access.roles) || access.roles.length === 0) {
      const { error: roleError } = await supabase.rpc("account_enable_buyer_v1");
      if (roleError) {
        console.error("SELBU DEFAULT BUYER ACTIVATION ERROR:", roleError.message);
        return NextResponse.redirect(new URL("/login?error=account_setup", url.origin));
      }
    }
  }

  // Persist the non-authoritative registration preference so a later Google
  // login does not auto-enable Buyer for a pending Seller-only applicant.
  if (requestedMode === "seller") {
    const { error: metadataError } = await supabase.auth.updateUser({ data: { account_type: "seller" } });
    if (metadataError) {
      console.error("SELBU SELLER REGISTRATION PREFERENCE ERROR:", metadataError.message);
      return NextResponse.redirect(new URL("/login?error=account_setup", url.origin));
    }
  }

  if (safeNext) return NextResponse.redirect(new URL(safeNext, url.origin));

  // Seller access is still granted only by the database seller-approval trigger.
  if (requestedMode === "seller" || requestedMode === "both") {
    return NextResponse.redirect(new URL("/sell", url.origin));
  }
  return NextResponse.redirect(new URL("/auth/continue", url.origin));
}
