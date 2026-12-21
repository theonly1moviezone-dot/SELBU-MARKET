import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { googleVerificationClient, hasLinkedProvider, sameOrigin, verificationAvailable } from "@/lib/delivery-pin-verification";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Ombi si sahihi." }, { status: 403 });
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return NextResponse.json({ error: "Ingia kwanza." }, { status: 401 });
  if (!verificationAvailable() || !hasLinkedProvider(data.user, "google"))
    return NextResponse.json({ error: "Google haipatikani kwa akaunti hii." }, { status: 400 });
  const callback = new URL("/api/account/delivery-pin/google/callback", request.url);
  const client = await googleVerificationClient();
  const result = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString(), skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (result.error || !result.data.url) return NextResponse.json({ error: "Imeshindikana kuanzisha Google." }, { status: 503 });
  return NextResponse.json({ url: result.data.url }, { headers: { "Cache-Control": "no-store" } });
}
