import { validPinConfirmation } from "@/lib/delivery-pin-input";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Ingia kwenye akaunti yako kwanza." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const { data, error } = await supabase.rpc("buyer_get_delivery_confirmation_pin_status_v1");
  if (error || !data) {
    return NextResponse.json({ error: "Imeshindikana kupata hali ya PIN." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ success: true, status: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();

  if (authError || !auth.user) {
    return NextResponse.json({ error: "Ingia kwenye akaunti yako kwanza." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ombi si sahihi." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Ombi si sahihi." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  if (payload.action === "set_pin") {
    if (!validPinConfirmation(payload.pin, payload.confirmPin)) {
      return NextResponse.json({ error: "PIN lazima iwe na tarakimu sita." }, { status: 400 });
    }

    const { data, error } = await supabase.rpc("buyer_set_delivery_confirmation_pin_v1", {
      p_pin: payload.pin,
      p_confirm_pin: payload.confirmPin,
      p_current_pin: typeof payload.currentPin === "string" ? payload.currentPin : null,
    });
    if (error || !data || data.success !== true) {
      const messages: Record<string, string> = {
        current_pin_invalid: "PIN ya sasa si sahihi.",
        temporarily_locked: "PIN imefungwa kwa muda. Jaribu baadaye.",
        pin_reused: "Tumia PIN ambayo hujawahi kutumia.",
      };
      return NextResponse.json({ error: messages[data?.code] || "Imeshindikana kuhifadhi PIN." }, { status: 400 });
    }
    return NextResponse.json({ success: true, data });
  }

  if (payload.action === "confirm_delivery") {
    if (
      typeof payload.orderItemId !== "string" ||
      !UUID_PATTERN.test(payload.orderItemId) ||
      typeof payload.pin !== "string" ||
      !/^\d{6}$/.test(payload.pin) ||
      typeof payload.idempotencyKey !== "string" ||
      !UUID_PATTERN.test(payload.idempotencyKey)
    ) {
      return NextResponse.json({ error: "Taarifa za uthibitisho hazijakamilika." }, { status: 400 });
    }

    const { data, error } = await supabase.rpc("buyer_confirm_order_item_delivery_with_pin_v1", {
      p_order_item_id: payload.orderItemId,
      p_pin: payload.pin,
      p_idempotency_key: payload.idempotencyKey,
    });

    if (error || !data || data.success !== true) {
      return NextResponse.json(
        { error: error ? "Uthibitisho haujafanikiwa." : (data?.message || "Uthibitisho haujafanikiwa.") },
        { status: 400 }
      );
    }
    return NextResponse.json({ success: true, serverVerified: true, data });
  }

  return NextResponse.json({ error: "Kitendo hakitambuliki." }, { status: 400 });
}
