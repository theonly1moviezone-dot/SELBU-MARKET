import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const accountType = url.searchParams.get("account_type");

  const supabase = await createSupabaseServerClient();

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
  }

  if (
    accountType === "buyer" ||
    accountType === "seller" ||
    accountType === "both"
  ) {
    const { error: updateError } = await supabase.auth.updateUser({
      data: { account_type: accountType },
    });

    if (updateError) {
      return NextResponse.redirect(
        new URL("/login?error=account_setup", url.origin)
      );
    }
  }

  const finalAccountType =
    accountType || data.user.user_metadata?.account_type;

  const destination =
    finalAccountType === "seller" || finalAccountType === "both"
      ? "/sell"
      : "/account";

  return NextResponse.redirect(new URL(destination, url.origin));
}
