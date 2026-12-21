import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { createClient, type User } from "@supabase/supabase-js";

const grantCookie = "selbu-delivery-pin-grant";
const verifierCookie = "selbu-pin-google-code-verifier";
const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, path: "/", maxAge: 300,
};

export function hasLinkedProvider(user: User, provider: "google" | "email") {
  return user.identities?.some((identity) => identity.provider === provider) === true;
}

export function verificationAvailable() {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function isolatedAuth() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function googleVerificationClient() {
  const jar = await cookies();
  // A separate PKCE verifier keeps recovery separate from ordinary sign-in.
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: {
      flowType: "pkce", persistSession: true, autoRefreshToken: false,
      detectSessionInUrl: false, storageKey: "selbu-pin-google",
      storage: {
        getItem: (key) => key === verifierCookie ? jar.get(verifierCookie)?.value ?? null : null,
        setItem: (key, value) => { if (key === verifierCookie) jar.set(verifierCookie, value, cookieOptions); },
        removeItem: (key) => { if (key === verifierCookie) jar.delete(verifierCookie); },
      },
    },
  });
}

function serviceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("PIN verification is unavailable.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function issuePinResetGrant(userId: string) {
  const token = randomBytes(32).toString("hex");
  const { error } = await serviceClient().from("buyer_delivery_pin_reset_grants").insert({
    token_hash: hashToken(token), user_id: userId, expires_at: new Date(Date.now() + 300000).toISOString(),
  });
  if (error) throw new Error("PIN verification is unavailable.");
  (await cookies()).set(grantCookie, token, cookieOptions);
}

export async function resetVerifiedPin(userId: string, pin: string) {
  const jar = await cookies();
  const token = jar.get(grantCookie)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return { success: false, code: "verification_required" };
  const { data, error } = await serviceClient().rpc("buyer_reset_delivery_pin_verified_v1", {
    p_user: userId, p_token_hash: hashToken(token), p_pin: pin,
  });
  jar.delete(grantCookie);
  if (error || !data) throw new Error("PIN reset is unavailable.");
  return data as { success: boolean; code?: string };
}

export function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
