# Customer Care and Supabase Auth security configuration

## Leaked Password Protection

The live Supabase Security Advisor reports **Leaked Password Protection Disabled** (external-facing warning). Supabase Auth can check newly set passwords against Have I Been Pwned and reject compromised passwords.

This is an Auth project configuration, not a SQL migration. It may be configurable through supported Supabase Auth password-security settings / dashboard configuration depending on the project's current plan and Auth configuration. This inspection did not change the setting. Do not report it as fixed until the project setting and safe password-change/registration behavior are verified.

## Recommended configuration

- Enable leaked-password protection in SELBU Supabase Auth password-security settings.
- Keep password strength and minimum length aligned with account UX.
- Test registration and password-change/reset flows using a known compromised test password in a non-production environment; never use a customer's password.
- Confirm OAuth/social sign-in and existing accounts remain unaffected. This check applies when a password is set or changed; it is not a forced reset of all existing accounts.
- Do not add a client-side Have I Been Pwned integration or send user passwords to application code for a second check. Let Supabase Auth perform the check.
- Re-run Security Advisor after an authorized setting change.

## Current status

**Not resolved.** No production Auth setting was changed in this work.
