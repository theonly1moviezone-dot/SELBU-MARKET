import test from "node:test";
import assert from "node:assert/strict";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { verifyGooglePinIdentity } from "../src/lib/google-pin-claims.ts";

const now = 1800000000;
const expected = { clientId: "client", subject: "linked-sub", nonce: "challenge", issuedAt: now - 10 };
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwks = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: "test", alg: "RS256" }] });
async function token(overrides = {}, signingKey = privateKey) {
  return new SignJWT({ nonce: "challenge", auth_time: now - 5, ...overrides })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer("https://accounts.google.com").setAudience("client")
    .setSubject("linked-sub").setIssuedAt(now - 5).setExpirationTime(now + 60)
    .sign(signingKey);
}
test("accepts a signed, recent Google identity bound to the linked subject and nonce", async () => {
  await verifyGooglePinIdentity(await token(), jwks, expected, now);
});
test("rejects stale, future, missing, mismatched or untrusted authentication", async () => {
  for (const claims of [{ auth_time: now - 1000 }, { auth_time: now + 31 }, { auth_time: undefined },
    { nonce: "wrong" }, { azp: "other" }]) {
    await assert.rejects(verifyGooglePinIdentity(await token(claims), jwks, expected, now));
  }
  await assert.rejects(verifyGooglePinIdentity(await token(), jwks, { ...expected, subject: "other" }, now));
  await assert.rejects(verifyGooglePinIdentity(await token(), jwks, { ...expected, clientId: "other" }, now));
  const other = await generateKeyPair("RS256");
  await assert.rejects(verifyGooglePinIdentity(await token({}, other.privateKey), jwks, expected, now));
});
