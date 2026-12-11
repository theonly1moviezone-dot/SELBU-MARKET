# Local payment brand artwork

These image files are stored locally so the seller payment-method UI does not depend on third-party image hosting.

## Downloaded assets

| Provider ID | Local file | Source |
|---|---|---|
| mpesa | mpesa.png | https://github.com/ClickPesa/developers.docs/blob/main/images/m-pesa-logo.png |
| airtel_money | airtel_money.png | https://github.com/ClickPesa/developers.docs/blob/main/images/airtel-money-logo.png |
| mixx_by_yas | mixx_by_yas.png | https://github.com/ClickPesa/developers.docs/blob/main/images/mixx-by-yass-tigo-pesa.png |
| halopesa | halopesa.png | https://github.com/ClickPesa/developers.docs/blob/main/images/halopesa-logo.png |\n| t_pesa | t_pesa.png | https://github.com/auratohq/payments-icons/blob/main/payment-methods/t-pesa.png |\n| azam_pesa | azam_pesa.png | https://github.com/auratohq/payments-icons/blob/main/payment-methods/azampesa.png |
| absa | absa.png | https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/ABSA-Logo.png |\n| dtb | dtb.png | https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/dtb-logo.png |\n| stanbic | stanbic.png | https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/Stanbic-logo.png |\n| scb | standard_chartered.png | https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/Standard-Chartered-logo.png |\n| crdb | crdb.png | https://github.com/ClickPesa/developers.docs/blob/main/images/crdb-bank-tanzania-logo.png |
| nmb | nmb.jpg | https://github.com/ClickPesa/developers.docs/blob/main/images/Nmb_logo.jpg |
| gtbank | gtbank.png | https://github.com/ClickPesa/developers.docs/blob/main/images/GTBank_logo.png |

The images were visually checked and mapped to the matching existing provider IDs. Their source project is ClickPesa's public developer documentation; they are not presented as assets supplied directly by each bank or mobile network.

## Adding more logos

Use the existing provider ID as the filename stem, add the local file here, then update src/lib/payment-providers.ts with its logoPath, logoSource, and verification status. Never map a different institution's artwork to fill a missing logo.
