# Local payment brand artwork

Place only genuine provider-owned artwork in this directory.

Naming convention: `<provider-id>.svg` or `<provider-id>.png`.

A logo must not be activated in `src/lib/payment-providers.ts` until:
- the exact image is obtained from an official provider website or official brand/media publication;
- the artwork is visually verified against that official source;
- the file is committed locally here;
- the registry is updated with its local `logoPath` and `logoVerificationStatus: "verified"`.

No generated approximations, favicons, Clearbit, third-party logo APIs, or other providers' artwork are permitted.

Until an asset is verified, the payment logo component displays a provider-ID-derived initials mark. This is an identity-specific fallback only; it is not represented as the provider's official logo.

The directory currently contains no provider logo assets. Do not mark any provider as logo-verified until its local file and source have both been checked.
