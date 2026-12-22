import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const migration=fs.readFileSync("supabase/migrations/20261216120000_verified_delivery_invitation_acceptance.sql","utf8");
const api=fs.readFileSync("src/app/api/delivery/invitations/accept/route.ts","utf8");
test("delivery invitation acceptance requires a verified email or phone and revokes the unverified RPC",()=>{
 assert.match(migration,/email_confirmed_at IS NOT NULL OR u\.phone_confirmed_at IS NOT NULL/);
 assert.match(migration,/REVOKE ALL ON FUNCTION public\.delivery_accept_assignment_invitation_v1\(text\) FROM PUBLIC,anon,authenticated/);
 assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.delivery_accept_assignment_invitation_v2\(text\) TO authenticated/);
 assert.match(api,/delivery_accept_assignment_invitation_v2/);
});
