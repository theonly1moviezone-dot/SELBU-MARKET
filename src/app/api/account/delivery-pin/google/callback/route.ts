import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { issuePinResetGrant, verificationAvailable } from "@/lib/delivery-pin-verification";
import { finishGooglePinVerification, googlePinVerificationAvailable } from "@/lib/google-pin-reauth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const finish = (state: string) => NextResponse.redirect(new URL("/account/security?pinReset=" + state, url.origin));
  if (!verificationAvailable() || !googlePinVerificationAvailable()) return finish("failed");
  try {
    const current = await createSupabaseServerClient();
    const { data: auth, error } = await current.auth.getUser();
    if (error || !auth.user) return finish("failed");
    await finishGooglePinVerification(request, auth.user);
    await issuePinResetGrant(auth.user.id);
    return finish("verified");
  } catch {
    return finish("failed");
  }
}
