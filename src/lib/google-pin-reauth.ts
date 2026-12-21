import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createRemoteJWKSet } from "jose";
import type { User } from "@supabase/supabase-js";
import { verifyGooglePinIdentity } from "@/lib/google-pin-claims";

const cookieName = "selbu-google-pin-challenge";
const options = { httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, path: "/api/account/delivery-pin/google", maxAge: 300 };
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

function config() {
  const clientId = process.env.GOOGLE_PIN_RECOVERY_CLIENT_ID;
  const secret = process.env.GOOGLE_PIN_RECOVERY_CLIENT_SECRET;
  if (!clientId || !secret) throw new Error("Google recovery unavailable.");
  return { clientId, secret };
}

export function googlePinVerificationAvailable() {
  return Boolean(process.env.GOOGLE_PIN_RECOVERY_CLIENT_ID && process.env.GOOGLE_PIN_RECOVERY_CLIENT_SECRET);
}

export function linkedGoogleSubject(user: User) {
  const identity = user.identities?.find((item) => item.provider === "google");
  const subject = identity?.identity_data?.sub;
  return typeof subject === "string" && subject.length > 0 ? subject : null;
}

function sign(value: string) {
  return createHmac("sha256", config().secret).update("selbu-pin-google-v1:" + value).digest("hex");
}

type Challenge = { userId: string; state: string; nonce: string; verifier: string; issuedAt: number; redirectUri: string };

export async function beginGooglePinVerification(userId: string, redirectUri: string) {
  const { clientId } = config();
  const challenge: Challenge = {
    userId, redirectUri, issuedAt: Math.floor(Date.now() / 1000),
    state: randomBytes(32).toString("base64url"),
    nonce: randomBytes(32).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(challenge)).toString("base64url");
  (await cookies()).set(cookieName, encoded + "." + sign(encoded), options);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code",
    scope: "openid email", state: challenge.state, nonce: challenge.nonce,
    code_challenge: createHash("sha256").update(challenge.verifier).digest("base64url"),
    code_challenge_method: "S256",
    claims: JSON.stringify({ id_token: { auth_time: { essential: true } } }),
  }).toString();
  return url.toString();
}

export async function finishGooglePinVerification(request: Request, user: User) {
  const jar = await cookies();
  const raw = jar.get(cookieName)?.value;
  jar.delete({ name: cookieName, path: options.path });
  if (!raw) throw new Error("Missing challenge.");
  const parts = raw.split(".");
  if (parts.length !== 2 || !/^[a-f0-9]{64}$/.test(parts[1])) throw new Error("Invalid challenge.");
  const [encoded, signature] = parts;
  if (!timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(sign(encoded), "hex")))
    throw new Error("Invalid challenge.");
  const challenge = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Challenge;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const subject = linkedGoogleSubject(user);
  const now = Math.floor(Date.now() / 1000);
  if (!code || !subject || challenge.userId !== user.id || url.searchParams.get("state") !== challenge.state ||
      challenge.redirectUri !== url.origin + url.pathname || !Number.isInteger(challenge.issuedAt) ||
      now - challenge.issuedAt > 300 || challenge.issuedAt > now + 30)
    throw new Error("Invalid challenge.");

  const { clientId, secret } = config();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code", code, client_id: clientId, client_secret: secret,
      redirect_uri: challenge.redirectUri, code_verifier: challenge.verifier,
    }),
  });
  if (!response.ok) throw new Error("Google verification failed.");
  const result: { id_token?: unknown } = await response.json();
  if (typeof result.id_token !== "string") throw new Error("Missing Google identity token.");
  await verifyGooglePinIdentity(result.id_token, googleKeys, {
    clientId, subject, nonce: challenge.nonce, issuedAt: challenge.issuedAt,
  });
}
