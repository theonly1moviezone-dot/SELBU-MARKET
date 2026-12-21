import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { sameOrigin, verificationAvailable } from "@/lib/delivery-pin-verification";
import { beginGooglePinVerification, googlePinVerificationAvailable, linkedGoogleSubject } from "@/lib/google-pin-reauth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Ombi si sahihi." }, { status: 403 });
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return NextResponse.json({ error: "Ingia kwanza." }, { status: 401 });
  if (!verificationAvailable() || !googlePinVerificationAvailable() || !linkedGoogleSubject(data.user))
    return NextResponse.json({ error: "Google haipatikani kwa akaunti hii." }, { status: 400 });
  const callback = new URL("/api/account/delivery-pin/google/callback", request.url);
  const url = await beginGooglePinVerification(data.user.id, callback.toString());
  return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
}
