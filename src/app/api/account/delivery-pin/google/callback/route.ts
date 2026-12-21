import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { googleVerificationClient, hasLinkedProvider, issuePinResetGrant, verificationAvailable } from "@/lib/delivery-pin-verification";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const finish = (state: string) => NextResponse.redirect(new URL("/account/security?pinReset=" + state, url.origin));
  const code = url.searchParams.get("code");
  if (!code || !verificationAvailable()) return finish("failed");
  try {
    const current = await createSupabaseServerClient();
    const { data: auth, error: authError } = await current.auth.getUser();
    if (authError || !auth.user || !hasLinkedProvider(auth.user, "google")) return finish("failed");
    const isolated = await googleVerificationClient();
    const { data, error } = await isolated.auth.exchangeCodeForSession(code);
    if (error || !data.user || data.user.id !== auth.user.id || !hasLinkedProvider(data.user, "google"))
      return finish("failed");
    await issuePinResetGrant(auth.user.id);
    return finish("verified");
  } catch {
    return finish("failed");
  }
}
