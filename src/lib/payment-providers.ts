/**
 * SELBU MARKET payment institution registry.
 *
 * Registry scope is intentionally limited to the institutions already selectable
 * in Seller > Payment Methods. IDs are persisted by save_seller_payment_method;
 * do not rename them without a database migration.
 *
 * Institutional directory references:
 * - Bank of Tanzania: https://www.bot.go.tz/BankSupervision/Institutions
 * - Tanzania Bankers Association: https://tanzaniabankers.org/about-us-tanzania-bankers-association/
 *
 * A provider is NOT marked logo-verified until a recognizable matching artwork
 * file has been copied into /public/payment-brands and visually checked against
 * a public provider/payment documentation source. Source provenance is recorded
 * per provider. Never map another institution's artwork to fill a missing logo.
 */
export type PaymentMethodType = "mobile_money" | "lipa_namba" | "bank_account";
export type PaymentProviderCategory = "mobile_money" | "bank" | "financial_institution";

export type PaymentProvider = {
  id: string;
  name: string;
  category: PaymentProviderCategory;
  officialWebsite: string | null;
  logoPath: `/payment-brands/${string}` | null;
  logoVerificationStatus: "verified" | "pending";
  logoSource: string | null;
  enabled: boolean;
  supportedMethods: PaymentMethodType[];
  brandColor?: string;
};

const mobileMoneyProviders: PaymentProvider[] = [
  { id: "mpesa", name: "M-Pesa · Vodacom", category: "mobile_money", officialWebsite: "https://vodacom.co.tz/", logoPath: "/payment-brands/mpesa.png", logoVerificationStatus: "verified", logoSource: "https://github.com/ClickPesa/developers.docs/blob/main/images/m-pesa-logo.png", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#e21b2d" },
  { id: "airtel_money", name: "Airtel Money", category: "mobile_money", officialWebsite: "https://airtel.co.tz/", logoPath: "/payment-brands/airtel_money.png", logoVerificationStatus: "verified", logoSource: "https://github.com/ClickPesa/developers.docs/blob/main/images/airtel-money-logo.png", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#e32636" },
  { id: "mixx_by_yas", name: "Mixx by Yas", category: "mobile_money", officialWebsite: "https://mixx.co.tz/", logoPath: "/payment-brands/mixx_by_yas.png", logoVerificationStatus: "verified", logoSource: "https://github.com/ClickPesa/developers.docs/blob/main/images/mixx-by-yass-tigo-pesa.png", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#2455a6" },
  { id: "halopesa", name: "HaloPesa", category: "mobile_money", officialWebsite: "https://halotel.co.tz/halo-pesa/", logoPath: "/payment-brands/halopesa.png", logoVerificationStatus: "verified", logoSource: "https://github.com/ClickPesa/developers.docs/blob/main/images/halopesa-logo.png", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#f28c00" },
  { id: "t_pesa", name: "T-Pesa · TTCL", category: "mobile_money", officialWebsite: "https://ttcl.co.tz/", logoPath: "/payment-brands/t_pesa.png", logoVerificationStatus: "verified", logoSource: "https://github.com/auratohq/payments-icons/blob/main/payment-methods/t-pesa.png", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#0a9c8e" },
  { id: "azam_pesa", name: "AzamPesa", category: "mobile_money", officialWebsite: "https://azampesa.co.tz/", logoPath: "/payment-brands/azam_pesa.png", logoVerificationStatus: "verified", logoSource: "https://github.com/auratohq/payments-icons/blob/main/payment-methods/azampesa.png", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#2464b4" },
];

const bankProviders: PaymentProvider[] = [
  { id: "absa", name: "Absa Bank Tanzania", category: "bank", officialWebsite: "https://absa.co.tz/", logoPath: "/payment-brands/absa.png", logoVerificationStatus: "verified", logoSource: "https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/ABSA-Logo.png", enabled: true, supportedMethods: ["bank_account"] },
  { id: "access_bank", name: "Access Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "akiba", name: "Akiba Commercial Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "amana", name: "Amana Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "azania", name: "Azania Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "boa", name: "Bank of Africa Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "baroda", name: "Bank of Baroda Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "boi", name: "Bank of India Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "canara", name: "Canara Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "china_dasheng", name: "China Dasheng Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "citibank", name: "Citibank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "cooperative", name: "Cooperative Bank of Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "crdb", name: "CRDB Bank", category: "bank", officialWebsite: "https://crdbbank.co.tz/", logoPath: "/payment-brands/crdb.png", logoVerificationStatus: "verified", logoSource: "https://github.com/ClickPesa/developers.docs/blob/main/images/crdb-bank-tanzania-logo.png", enabled: true, supportedMethods: ["bank_account"] },
  { id: "dcb", name: "DCB Commercial Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "dtb", name: "Diamond Trust Bank Tanzania", category: "bank", officialWebsite: "https://dtbafrica.com/", logoPath: "/payment-brands/dtb.png", logoVerificationStatus: "verified", logoSource: "https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/dtb-logo.png", enabled: true, supportedMethods: ["bank_account"] },
  { id: "ecobank", name: "Ecobank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "equity", name: "Equity Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "exim", name: "Exim Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "gtbank", name: "Guaranty Trust Bank Tanzania", category: "bank", officialWebsite: "https://www.gtbank.com/", logoPath: "/payment-brands/gtbank.png", logoVerificationStatus: "verified", logoSource: "https://github.com/ClickPesa/developers.docs/blob/main/images/GTBank_logo.png", enabled: true, supportedMethods: ["bank_account"] },
  { id: "habib", name: "Africa & Gulf Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "im", name: "I&M Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "icb", name: "International Commercial Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "kcb", name: "KCB Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "letshego", name: "Letshego Faidika Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "maendeleo", name: "Maendeleo Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "mkombozi", name: "Mkombozi Commercial Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "mwalimu", name: "Mwalimu Commercial Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "mwanga_hakika", name: "Mwanga Hakika Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "nbc", name: "National Bank of Commerce (NBC)", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "nmb", name: "NMB Bank", category: "bank", officialWebsite: "https://nmbbank.co.tz/", logoPath: "/payment-brands/nmb.jpg", logoVerificationStatus: "verified", logoSource: "https://github.com/ClickPesa/developers.docs/blob/main/images/Nmb_logo.jpg", enabled: true, supportedMethods: ["bank_account"] },
  { id: "ncba", name: "NCBA Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "pbz", name: "People's Bank of Zanzibar", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "stanbic", name: "Stanbic Bank Tanzania", category: "bank", officialWebsite: "https://www.stanbicbank.co.tz/", logoPath: "/payment-brands/stanbic.png", logoVerificationStatus: "verified", logoSource: "https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/Stanbic-logo.png", enabled: true, supportedMethods: ["bank_account"] },
  { id: "scb", name: "Standard Chartered Tanzania", category: "bank", officialWebsite: "https://www.sc.com/tz/", logoPath: "/payment-brands/standard_chartered.png", logoVerificationStatus: "verified", logoSource: "https://github.com/Kelvin001-code/revolution_events/blob/ea011fdff92c87e028911ec4eb97bcb650e0d7a4/public/Standard-Chartered-logo.png", enabled: true, supportedMethods: ["bank_account"] },
  { id: "tcb", name: "Tanzania Commercial Bank", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "uba", name: "United Bank for Africa Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "finca", name: "FINCA Microfinance Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "selcom_microfinance", name: "Selcom Microfinance Bank Tanzania", category: "bank", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "tadb", name: "Tanzania Agricultural Development Bank", category: "financial_institution", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
  { id: "tmrc", name: "Tanzania Mortgage Refinance Company", category: "financial_institution", officialWebsite: null, logoPath: null, logoVerificationStatus: "pending", logoSource: null, enabled: true, supportedMethods: ["bank_account"] },
];

export const PAYMENT_PROVIDERS: PaymentProvider[] = [...mobileMoneyProviders, ...bankProviders];
export const MOBILE_MONEY_PROVIDERS = mobileMoneyProviders;
export const BANK_PROVIDERS = bankProviders;
export const PAYMENT_PROVIDER_BY_ID = new Map(PAYMENT_PROVIDERS.map((provider) => [provider.id, provider]));

export function getPaymentProvider(providerId: string | null | undefined): PaymentProvider | undefined {
  return providerId ? PAYMENT_PROVIDER_BY_ID.get(providerId) : undefined;
}
