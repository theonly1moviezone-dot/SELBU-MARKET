import { googlePinVerificationAvailable, linkedGoogleSubject } from "@/lib/google-pin-reauth";
import { validPinConfirmation } from "@/lib/delivery-pin-input";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { hasLinkedProvider, isolatedAuth, issuePinResetGrant, resetVerifiedPin, sameOrigin, verificationAvailable } from "@/lib/delivery-pin-verification";

export async function POST(request: Request) {
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (!sameOrigin(request)) return reply({ error: "Ombi si sahihi." }, 403);
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return reply({ error: "Ingia kwenye akaunti yako kwanza." }, 401);
  if (!verificationAvailable()) return reply({ error: "Uthibitisho wa utambulisho haujawezeshwa." }, 503);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch { return reply({ error: "Ombi si sahihi." }, 400); }

  const user = auth.user;
  try {
    if (body.action === "send_email") {
      if (!hasLinkedProvider(user, "email") || !user.email || !user.email_confirmed_at)
        return reply({ error: "Akaunti hii haina barua pepe iliyothibitishwa iliyounganishwa." }, 400);
      const { error } = await isolatedAuth().auth.signInWithOtp({
        email: user.email, options: { shouldCreateUser: false },
      });
      return error ? reply({ error: "Imeshindikana kutuma msimbo. Jaribu tena baadaye." }, 400) : reply({ success: true });
    }
    if (body.action === "verify_email") {
      if (!hasLinkedProvider(user, "email") || !user.email || !user.email_confirmed_at ||
          typeof body.code !== "string" || !/^\d{6}$/.test(body.code))
        return reply({ error: "Msimbo si sahihi." }, 400);
      const { data, error } = await isolatedAuth().auth.verifyOtp({ email: user.email, token: body.code, type: "email" });
      if (error || data.user?.id !== user.id) return reply({ error: "Msimbo haujathibitishwa." }, 400);
      await issuePinResetGrant(user.id);
      return reply({ success: true });
    }
    if (body.action === "reset") {
      if (!validPinConfirmation(body.pin, body.confirmPin))
        return reply({ error: "PIN lazima iwe na tarakimu sita na ithibitisho lifanane." }, 400);
      const result = await resetVerifiedPin(user.id, body.pin);
      if (!result.success) return reply({ error: result.code === "pin_reused" ? "Tumia PIN ambayo hujawahi kutumia." : "Thibitisha utambulisho wako tena." }, 400);
      return reply({ success: true });
    }
    return reply({ error: "Kitendo hakitambuliki." }, 400);
  } catch {
    return reply({ error: "Uthibitisho wa PIN haupatikani kwa sasa." }, 503);
  }
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  const headers = { "Cache-Control": "no-store" };
  if (authError || !auth.user) return NextResponse.json({ error: "Ingia kwanza." }, { status: 401, headers });
  const { data: status, error } = await supabase.rpc("buyer_get_delivery_confirmation_pin_status_v1");
  if (error || !status) return NextResponse.json({ error: "Hali ya PIN haipatikani." }, { status: 503, headers });
  return NextResponse.json({
    success: true, status, verificationAvailable: verificationAvailable(),
    providers: { google: googlePinVerificationAvailable() && Boolean(linkedGoogleSubject(auth.user)),
      email: hasLinkedProvider(auth.user, "email") && Boolean(auth.user.email && auth.user.email_confirmed_at) },
  }, { headers });
}

