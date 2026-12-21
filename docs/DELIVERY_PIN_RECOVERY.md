# Delivery PIN recovery

The account security page supports first-time PIN creation, old-PIN changes and verified recovery. PINs are hashed with PostgreSQL pgcrypto bcrypt. The migration retains previous hashes to reject reuse and serializes changes with a per-user advisory lock and row lock.

## Configuration

- Set the server-only `SUPABASE_SERVICE_ROLE_KEY` to the project service-role key. Never expose it through a `NEXT_PUBLIC_` variable. Without it, recovery is unavailable and fails closed.
- Enable Google in Supabase Auth. Configure a Google OAuth web client with the exact application callback URI ending in `/api/account/delivery-pin/google/callback` and set server-only `GOOGLE_PIN_RECOVERY_CLIENT_ID` and `GOOGLE_PIN_RECOVERY_CLIENT_SECRET`. Enable Google's security bundle for `auth_time`. Recovery verifies the signed ID token, linked Google subject, nonce, audience and recent authentication time. Google may reuse an older session, which is rejected until the user authenticates recently.
- For email recovery, enable email authentication and configure the Supabase email template to deliver the six-digit `{{ .Token }}` code. The account must have a confirmed linked email identity. Supabase verifies the code and the returned user must match the current account.
- Apply the additive migration through the normal reviewed database release process. No production migration is run by the application or CI.

The server issues a five-minute, single-use reset grant after successful verification. Only its SHA-256 digest is stored in the database. The token is in an HTTP-only cookie and is consumed atomically during reset. Provider settings, email delivery and live Google consent require environment-specific verification.
