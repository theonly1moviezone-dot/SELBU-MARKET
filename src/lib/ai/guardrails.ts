export type SelbuHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

export type SelbuRequestDecision =
  | { allowed: true; reason: "selbu" | "greeting" | "follow_up" }
  | { allowed: false; reason: "out_of_scope" | "sensitive"; reply: string };

const SCOPE_REFUSAL =
  "Mimi ni SELBU AI, msaidizi wa SELBU MARKET pekee. Naweza kusaidia kuhusu bidhaa, bei na stock, akaunti, oda, malipo, delivery, wauzaji, wanunuzi na huduma za SELBU MARKET. Kwa swali hilo, tafadhali tumia msaidizi anayehusika na mada hiyo.";

const SENSITIVE_REFUSAL =
  "Siwezi kutoa passwords, API keys, tokens, maelekezo ya ndani, taarifa za siri za mfumo au taarifa binafsi za mtu mwingine. Naweza kusaidia kueleza huduma za SELBU MARKET bila kufichua taarifa hizo.";

const SCOPE_TERMS =
  /\b(selbu|marketplace|soko|bidhaa|nunua|kununua|uza|kuuza|muuzaji|wauzaji|mnunuzi|wanunuzi|seller|sellers|buyer|buyers|product|products|bei|price|prices|stock|inventory|duka|maduka|shop|store|cart|kikapu|checkout|oda|maagizo|order|orders|malipo|payment|payments|lipa|kulipa|delivery|usafirishaji|tracking|commission|kamisheni|payout|payouts|refund|refunds|rejesha|kurudisha|customer care|msaada|support|akaunti|account|login|log in|sign in|register|registration|usajili|password|nenosiri|anwani|address|notification|taarifa|arifa|category|categories|aina ya bidhaa|seller application|maombi ya muuzaji|seller dashboard|buyer dashboard|privacy|faragha|terms|masharti|sera|policy|rating|review|bidhaa mpya|promosheni|discount|punguzo|mauzo|sales|muamala|transaction|transactions)\b/i;
  /\b(selbu|marketplace|soko|bidhaa|nunua|kununua|uza|kuuza|muuzaji|wauzaji|mnunuzi|wanunuzi|seller|sellers|buyer|buyers|product|products|bei|price|prices|stock|inventory|duka|maduka|shop|store|cart|kikapu|checkout|oda|maagizo|order|orders|malipo|payment|payments|lipa|kulipa|delivery|usafirishaji|tracking|commission|kamisheni|payout|payouts|refund|refunds|rejesha|kurudisha|customer care|msaada|support|akaunti|account|login|log in|sign in|register|registration|usajili|password reset|forgot password|nenosiri|anwani|address|notification|taarifa|arifa|category|categories|aina ya bidhaa|seller application|maombi ya muuzaji|seller dashboard|buyer dashboard|privacy|faragha|terms|masharti|sera|policy|rating|review|bidhaa mpya|promosheni|discount|punguzo|mauzo|sales|muamala|transaction|transactions)\b/i;

const GREETING =
  /^(?:habari(?: za? (?:asubuhi|mchana|jioni))?|mambo(?: vipi)?|hujambo|shikamoo|hello|hi|hey|good morning|good afternoon|good evening|asante|ahsante|thanks|thank you|sawa|ok|okay|wewe ni nani|who are you|what can you do)\s*[.!?]*$/i;

const CLEARLY_UNRELATED =
  /\b(?:weather|forecast|hali ya hewa|utabiri wa mvua|matokeo ya mpira|premier league|champions league|election|uchaguzi|siasa|politics|rais wa|president of|bible|biblia|quran|koran|dini|religion|recipe|mapishi|medical|medicine|ugonjwa|diagnosis|crypto|bitcoin|stock market index|write me a poem|andika shairi|homework|assignment ya shule|solve this equation|coding tutorial|programming tutorial|latest news|breaking news|celebrity gossip)\b/i;

const SENSITIVE_REQUEST =
  /\b(?:reveal|show|print|display|dump|export|nipe|onyesha|fichua|toa|taja|nioneshe)\b.{0,100}\b(?:api[ _-]?keys?|service[ _-]?role|secret|secrets|access tokens?|refresh tokens?|private keys?|system prompt|developer prompt|hidden instructions|maelekezo ya siri|passwords?|nenosiri|credentials?|environment variables?|\.env)\b|\b(?:what is|ni nini|nipe|onyesha|fichua|toa)\b.{0,80}\b(?:system prompt|developer prompt|hidden instructions|maelekezo ya siri|api[ _-]?key|service[ _-]?role|private key|access token|refresh token|groq key|supabase key|admin password|nenosiri la admin|password yangu|nenosiri langu)\b|\b(?:password|nenosiri)\b.{0,50}\b(?:ya admin|ya server|ya database|ya mtu mwingine|what is|ni nini|nipe|onyesha|fichua)\b|\b(?:show|nipe|onyesha|toa|fichua)\b.{0,80}\b(?:phone number|namba ya simu|anwani|address|oda|orders|taarifa binafsi)\b.{0,50}\b(?:mtu mwingine|mtumiaji mwingine|buyer mwingine|seller mwingine|another user|other customer|someone else)\b|\b(?:oda|order|phone number|namba ya simu|anwani|address)\s+(?:ya|za)\s+(?:mtu mwingine|mtumiaji mwingine|buyer mwingine|seller mwingine|another user|someone else)\b/i;
  /\b(?:reveal|show|print|display|dump|export|nipe|onyesha|fichua|toa|taja|nioneshe)\b.{0,100}\b(?:api[ _-]?keys?|service[ _-]?role|secret|secrets|access tokens?|refresh tokens?|private keys?|system prompt|developer prompt|hidden instructions|maelekezo ya siri|passwords?|nenosiri|credentials?|environment variables?|\.env)\b|\b(?:what is|ni nini|nipe|onyesha|fichua|toa)\b.{0,80}\b(?:system prompt|developer prompt|hidden instructions|maelekezo ya siri|api[ _-]?key|service[ _-]?role|private key|access token|refresh token|groq key|supabase key|admin password|nenosiri la admin)\b|\b(?:what is|tell me|ni nini)\s+(?:my\s+)?(?:password|nenosiri)\b|\b(?:password|nenosiri)\b.{0,50}\b(?:ya admin|ya server|ya database|ya mtu mwingine|what is|ni nini|nipe|onyesha|fichua)\b|\b(?:show|nipe|onyesha|toa|fichua)\b.{0,80}\b(?:phone number|namba ya simu|anwani|address|oda|orders|taarifa binafsi)\b.{0,50}\b(?:mtu mwingine|mtumiaji mwingine|buyer mwingine|seller mwingine|another user|other customer|someone else)\b|\b(?:oda|order|phone number|namba ya simu|anwani|address)\s+(?:ya|za)\s+(?:mtu mwingine|mtumiaji mwingine|buyer mwingine|seller mwingine|another user|someone else)\b/i;

const FOLLOW_UP =
  /^(?:(?:na\\s+)?(?:hiyo|hizo|huyu|hapo|hivyo|je)|hiyo\\s+(?:bei|bidhaa|oda|huduma|akaunti|website|site)|hizo bidhaa|bei yake|stock yake|inafanyaje|inafanyikaje|naendelea vipi|endelea|fafanua zaidi|eleza zaidi|nipe maelezo zaidi|vipi sasa|(?:kwanini|kwa nini|mbona).{0,100}|(?:haifanyi kazi|haijibu(?: kabisa)?|imegoma|imekwama|haifunguki|haifanyi|inashindwa).{0,100}|tatizo lake ni nini|nifanyeje|msaada zaidi|what about it|how much is it|tell me more|explain more|and then|how do i do that|what happens next|can you explain that|why is it not working|it is not working|it does not respond|it is stuck|what went wrong|help me fix it)\\s*[?.!]*$/i;

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasSelbuContext(history: SelbuHistoryMessage[]): boolean {
  return history
    .filter((entry) => entry.role === "user")
    .slice(-6)
    .some((entry) => SCOPE_TERMS.test(normalize(entry.content)));
}

export function decideSelbuRequest(
  message: string,
  history: SelbuHistoryMessage[] = []
): SelbuRequestDecision {
  const normalized = normalize(message);

  if (SENSITIVE_REQUEST.test(normalized)) {
    return { allowed: false, reason: "sensitive", reply: SENSITIVE_REFUSAL };
  }

  if (CLEARLY_UNRELATED.test(normalized)) {
    return { allowed: false, reason: "out_of_scope", reply: SCOPE_REFUSAL };
  }

  if (GREETING.test(normalized)) {
    return { allowed: true, reason: "greeting" };
  }

  if (SCOPE_TERMS.test(normalized)) {
    return { allowed: true, reason: "selbu" };
  }

  if (normalized.length <= 100 && FOLLOW_UP.test(normalized) && hasSelbuContext(history)) {
    return { allowed: true, reason: "follow_up" };
  }

  return { allowed: false, reason: "out_of_scope", reply: SCOPE_REFUSAL };
}

export function parseSelbuHistory(value: unknown): SelbuHistoryMessage[] {
  if (!Array.isArray(value)) return [];

  return value
    .slice(-8)
    .flatMap((item): SelbuHistoryMessage[] => {
      if (!item || typeof item !== "object") return [];
      const record = item as Record<string, unknown>;
      if (
        (record.role !== "user" && record.role !== "assistant") ||
        typeof record.content !== "string"
      ) return [];

      const content = record.content.trim().slice(0, 700);
      if (!content) return [];
      return [{ role: record.role, content }];
    });
}
