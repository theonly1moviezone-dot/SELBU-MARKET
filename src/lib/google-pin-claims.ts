import { jwtVerify, type JWTVerifyGetKey } from "jose";

export async function verifyGooglePinIdentity(
  token: string,
  key: JWTVerifyGetKey,
  expected: { clientId: string; subject: string; nonce: string; issuedAt: number },
  now = Math.floor(Date.now() / 1000),
) {
  const { payload } = await jwtVerify(token, key, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: expected.clientId,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "iat", "sub", "nonce", "auth_time"],
    clockTolerance: 30,
    maxTokenAge: "5m",
    currentDate: new Date(now * 1000),
  });
  const authenticatedAt = payload.auth_time;
  if (payload.sub !== expected.subject || payload.nonce !== expected.nonce ||
      (payload.azp !== undefined && payload.azp !== expected.clientId) ||
      (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== expected.clientId) ||
      typeof authenticatedAt !== "number" || !Number.isInteger(authenticatedAt) ||
      authenticatedAt < expected.issuedAt - 30 || authenticatedAt > now + 30 ||
      now - expected.issuedAt > 300 || expected.issuedAt > now + 30) {
    throw new Error("Fresh linked Google authentication required.");
  }
}
