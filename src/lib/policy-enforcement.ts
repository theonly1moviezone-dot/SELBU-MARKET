export const PRODUCT_TRUTHFULNESS_POLICY_VERSION = "2026-12-03-v1";

export type PolicyFinding = {
  code: "email" | "phone" | "external_link" | "social_handle" | "contact_request" | "off_platform_payment";
  message: string;
};

const digitWords: Record<string, string> = {
  zero: "0", sifuri: "0",
  one: "1", moja: "1",
  two: "2", mbili: "2",
  three: "3", tatu: "3",
  four: "4", nne: "4",
  five: "5", tano: "5",
  six: "6", sita: "6",
  seven: "7", saba: "7",
  eight: "8", nane: "8",
  nine: "9", tisa: "9",
};

function expandSpelledDigits(value: string) {
  return value.toLocaleLowerCase().replace(
    /\b(zero|sifuri|one|moja|two|mbili|three|tatu|four|nne|five|tano|six|sita|seven|saba|eight|nane|nine|tisa)\b/g,
    (word) => digitWords[word] ?? word,
  );
}

/**
 * Lightweight deterministic pre-check for user-generated listing text.
 * This is intentionally a layered signal, not a claim of perfect detection.
 * The database trigger remains the authoritative text guard for product writes.
 */
export function inspectMarketplaceText(value: string): PolicyFinding[] {
  const text = value.normalize("NFKC").toLocaleLowerCase();
  const findings: PolicyFinding[] = [];
  const add = (code: PolicyFinding["code"], message: string) => {
    if (!findings.some((finding) => finding.code === code)) findings.push({ code, message });
  };

  const emailLike = /[a-z0-9._%+-]+\s*(?:@|\[at\]|\(at\)|\s+at\s+)\s*[a-z0-9.-]+\s*(?:\.|\[dot\]|\(dot\)|\s+dot\s+)\s*[a-z]{2,}/i;
  if (emailLike.test(text)) add("email", "Ondoa anwani za email kwenye maelezo ya bidhaa.");

  if (/(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|instagram\.com|facebook\.com|tiktok\.com|snapchat\.com|x\.com\/)/i.test(text)) {
    add("external_link", "Viungo vya nje na njia za mawasiliano binafsi haziruhusiwi kwenye tangazo.");
  }

  if (/(?:whats?\s*app|wasap|telegram|instagram|facebook|tiktok|snapchat|dm\s+me|inbox\s+me|call\s+me|text\s+me|contact\s+me|nipigie|wasiliana\s+na\s+mimi|namba\s+yangu)/i.test(text)) {
    add("contact_request", "Usiweke maelekezo ya kuwasiliana nje ya SELBU MARKET.");
  }

  if (/(?:lipa\s+(?:moja\s+kwa\s+moja|kwenye\s+namba)|tuma\s+(?:pesa|hela)\s+(?:kwenye|kwa)|mpesa\s+(?:number|namba)|tigopesa\s+(?:number|namba)|airtel\s+money\s+(?:number|namba)|halo\s+pesa\s+(?:number|namba))/i.test(text)) {
    add("off_platform_payment", "Maelekezo ya malipo nje ya SELBU MARKET hayaruhusiwi.");
  }

  const expanded = expandSpelledDigits(text);
  const compact = expanded.replace(/[^a-z0-9]/g, "");
  const phonePatterns = [
    /(?:\+?255|00255)?0?[67]\d{8}/,
    /(?:\+?255|00255)[67]\d{8}/,
  ];
  if (phonePatterns.some((pattern) => pattern.test(compact))) {
    add("phone", "Ondoa namba za simu au namba za WhatsApp kwenye tangazo.");
  }

  if (/(?:^|\s)@[a-z0-9_.]{3,}/i.test(text)) {
    add("social_handle", "Majina ya akaunti za mitandao ya kijamii hayaruhusiwi kwenye tangazo.");
  }

  return findings;
}

export function validateProductListingText(name: string, description: string) {
  return inspectMarketplaceText([name, description].join("\n"));
}
