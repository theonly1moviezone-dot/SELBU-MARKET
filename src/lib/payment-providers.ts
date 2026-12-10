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
 * A provider is NOT marked logo-verified until its genuine official artwork has
 * been copied into /public/payment-brands and checked against its official source.
 * No favicon, Clearbit, generated, or third-party substitute is accepted here.
 */
export type PaymentMethodType = "mobile_money" | "lipa_namba" | "bank_account";
export type PaymentProviderCategory = "mobile_money" | "bank" | "financial_institution";

export type PaymentProvider = {
  id: string;
  name: string;
  category: PaymentProviderCategory;
  website: string;
  logoPath: `/payment-brands/${string}` | null;
  logoVerificationStatus: "verified" | "pending";
  logoSource: string;
  enabled: boolean;
  supportedMethods: PaymentMethodType[];
  brandColor?: string;
};

const mobileMoneyProviders: PaymentProvider[] = [
  { id: "mpesa", name: "M-Pesa · Vodacom", category: "mobile_money", website: "https://vodacom.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://vodacom.co.tz/assets/uploads/035_M_Pesa_General_Consumer_TC_ENG_Clean_Copy_04_July2025_34ea245454.pdf", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#e21b2d" },
  { id: "airtel_money", name: "Airtel Money", category: "mobile_money", website: "https://www.airtel.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.airtel.co.tz/", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#e32636" },
  { id: "mixx_by_yas", name: "Mixx by Yas", category: "mobile_money", website: "https://mixx.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://mixx.co.tz/", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#2455a6" },
  { id: "halopesa", name: "HaloPesa", category: "mobile_money", website: "https://halotel.co.tz/halo-pesa/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://halotel.co.tz/halo-pesa/", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#f28c00" },
  { id: "t_pesa", name: "T-Pesa · TTCL", category: "mobile_money", website: "https://www.ttcl.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.ttcl.co.tz/", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#0a9c8e" },
  { id: "azam_pesa", name: "AzamPesa", category: "mobile_money", website: "https://azampesa.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://azampesa.co.tz/wp-content/uploads/2023/05/AzamPesa-logo.png", enabled: true, supportedMethods: ["mobile_money", "lipa_namba"], brandColor: "#2464b4" },
];

const bankProviders: PaymentProvider[] = [
  { id: "absa", name: "Absa Bank Tanzania", category: "bank", website: "https://www.absa.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.absa.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "access_bank", name: "Access Bank Tanzania", category: "bank", website: "https://www.accessbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.accessbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "akiba", name: "Akiba Commercial Bank", category: "bank", website: "https://www.acbtz.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.acbtz.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "amana", name: "Amana Bank", category: "bank", website: "https://www.amanabank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.amanabank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "azania", name: "Azania Bank", category: "bank", website: "https://www.azaniabank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.azaniabank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "boa", name: "Bank of Africa Tanzania", category: "bank", website: "https://www.boatanzania.com/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.boatanzania.com/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "baroda", name: "Bank of Baroda Tanzania", category: "bank", website: "https://www.bankofbaroda.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.bankofbaroda.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "boi", name: "Bank of India Tanzania", category: "bank", website: "https://bankofindia.co.in/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://bankofindia.co.in/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "canara", name: "Canara Bank Tanzania", category: "bank", website: "https://canarabank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://canarabank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "china_dasheng", name: "China Dasheng Bank", category: "bank", website: "https://www.cdbbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.cdbbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "citibank", name: "Citibank Tanzania", category: "bank", website: "https://www.citibank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.citibank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "cooperative", name: "Cooperative Bank of Tanzania", category: "bank", website: "https://www.cbtbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.cbtbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "crdb", name: "CRDB Bank", category: "bank", website: "https://www.crdbbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.crdbbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "dcb", name: "DCB Commercial Bank", category: "bank", website: "https://www.dcb.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.dcb.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "dtb", name: "Diamond Trust Bank Tanzania", category: "bank", website: "https://dtbtanzania.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://dtbtanzania.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "ecobank", name: "Ecobank Tanzania", category: "bank", website: "https://www.ecobank.com/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.ecobank.com/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "equity", name: "Equity Bank Tanzania", category: "bank", website: "https://equitybank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://equitybank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "exim", name: "Exim Bank Tanzania", category: "bank", website: "https://www.eximbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.eximbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "gtbank", name: "Guaranty Trust Bank Tanzania", category: "bank", website: "https://www.gtbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.gtbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "habib", name: "Africa & Gulf Bank Tanzania", category: "bank", website: "https://www.habibafricanbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.habibafricanbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "im", name: "I&M Bank Tanzania", category: "bank", website: "https://www.imbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.imbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "icb", name: "International Commercial Bank Tanzania", category: "bank", website: "https://www.icbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.icbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "kcb", name: "KCB Bank Tanzania", category: "bank", website: "https://tz.kcbgroup.com/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://tz.kcbgroup.com/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "letshego", name: "Letshego Faidika Bank", category: "bank", website: "https://www.letshego.com/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.letshego.com/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "maendeleo", name: "Maendeleo Bank", category: "bank", website: "https://www.maendeleobank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.maendeleobank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "mkombozi", name: "Mkombozi Commercial Bank", category: "bank", website: "https://www.mkombozibank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.mkombozibank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "mwalimu", name: "Mwalimu Commercial Bank", category: "bank", website: "https://www.mcb.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.mcb.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "mwanga_hakika", name: "Mwanga Hakika Bank", category: "bank", website: "https://www.mhbbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.mhbbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "nbc", name: "National Bank of Commerce (NBC)", category: "bank", website: "https://www.nbctz.com/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.nbctz.com/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "nmb", name: "NMB Bank", category: "bank", website: "https://www.nmbbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.nmbbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "ncba", name: "NCBA Bank Tanzania", category: "bank", website: "https://ke.ncbagroup.com/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://ke.ncbagroup.com/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "pbz", name: "People's Bank of Zanzibar", category: "bank", website: "https://www.pbzbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.pbzbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "stanbic", name: "Stanbic Bank Tanzania", category: "bank", website: "https://www.stanbicbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.stanbicbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "scb", name: "Standard Chartered Tanzania", category: "bank", website: "https://www.sc.com/tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.sc.com/tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "tcb", name: "Tanzania Commercial Bank", category: "bank", website: "https://www.tpbbank.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.tpbbank.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "uba", name: "United Bank for Africa Tanzania", category: "bank", website: "https://www.ubagroup.com/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.ubagroup.com/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "finca", name: "FINCA Microfinance Bank Tanzania", category: "bank", website: "https://finca.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://finca.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "selcom_microfinance", name: "Selcom Microfinance Bank Tanzania", category: "bank", website: "https://selcommicrofinance.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://selcommicrofinance.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "tadb", name: "Tanzania Agricultural Development Bank", category: "financial_institution", website: "https://www.tadb.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.tadb.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
  { id: "tmrc", name: "Tanzania Mortgage Refinance Company", category: "financial_institution", website: "https://www.tmrc.co.tz/", logoPath: null, logoVerificationStatus: "pending", logoSource: "https://www.tmrc.co.tz/", enabled: true, supportedMethods: ["bank_account"] },
];

export const PAYMENT_PROVIDERS: PaymentProvider[] = [...mobileMoneyProviders, ...bankProviders];
export const MOBILE_MONEY_PROVIDERS = mobileMoneyProviders;
export const BANK_PROVIDERS = bankProviders;
export const PAYMENT_PROVIDER_BY_ID = new Map(PAYMENT_PROVIDERS.map((provider) => [provider.id, provider]));

export function getPaymentProvider(providerId: string | null | undefined): PaymentProvider | undefined {
  return providerId ? PAYMENT_PROVIDER_BY_ID.get(providerId) : undefined;
}
