# Local payment brand artwork

Place only genuine provider-owned artwork in this directory.

Naming convention: `<provider-id>.svg` or `<provider-id>.png`.

A logo must not be activated in `src/lib/payment-providers.ts` until:
- the exact image is obtained from an official provider website or official brand/media publication;
- the artwork is visually verified against that official source;
- the file is committed locally here;
- the registry is updated with its local `logoPath` and `logoVerificationStatus: "verified"`.

No generated approximations, favicons, Clearbit, third-party logo APIs, or other providers' artwork are permitted.

The directory is intentionally asset-empty until those source and visual checks are completed. The application will show a neutral pending indicator rather than a false logo.
