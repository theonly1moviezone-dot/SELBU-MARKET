# SELBU payment brand asset register

This register is the source of truth in `src/lib/payment-providers.ts`.

## Verification policy

A provider logo is considered verified only when:
1. Its official source is the provider's own website or official brand/media material.
2. The exact artwork is copied into `public/payment-brands/<provider-id>.<ext>`.
3. The registry has that local path and `logoVerificationStatus: "verified"`.
4. The local asset is checked visually against the official source.

Until then, `logoPath` remains `null` and the UI shows a neutral pending marker. This intentionally prevents a favicon, Clearbit response, guessed logo, or another institution's mark from being represented as official.

## Institutional reference sources

- Bank of Tanzania directory: https://www.bot.go.tz/BankSupervision/Institutions
- Tanzania Bankers Association directory: https://tanzaniabankers.org/about-us-tanzania-bankers-association/
- M-Pesa official terms with brand artwork: https://vodacom.co.tz/assets/uploads/035_M_Pesa_General_Consumer_TC_ENG_Clean_Copy_04_July2025_34ea245454.pdf
- Mixx by Yas official website: https://mixx.co.tz/
- Yas/Mixx official rebrand explanation: https://yas.co.tz/about-yas-faqs/
- HaloPesa official service page: https://halotel.co.tz/halo-pesa/
- AzamPesa official logo asset: https://azampesa.co.tz/wp-content/uploads/2023/05/AzamPesa-logo.png
- Airtel Tanzania official website: https://www.airtel.co.tz/
- TTCL official website: https://www.ttcl.co.tz/

## Current status

The source code currently contains six mobile money providers and 40 bank/financial-institution options. The selector IDs are persisted in existing seller payment records, so they have been preserved. The artwork itself is not yet locally verified; all 46 entries therefore remain pending, with zero locally verified logo files, rather than being falsely labelled official.

TADB and TMRC are classified as financial institutions, not commercial banks. They remain in the legacy selectable list to avoid silently removing existing persisted provider choices; product owners should decide separately whether to restrict future selection.
