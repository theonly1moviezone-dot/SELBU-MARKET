/**
 * Only the preceding user question can help resolve an elliptical follow-up.
 * It is untrusted input and never supplies identity, permissions or tool results.
 */
export function getPreviousQuestion(message: string, previous: unknown): string | null {
  if (typeof previous !== "string" || previous.length > 500) return null;
  const question = previous.trim();
  if (!question || question === message.trim()) return null;
  const current = message.trim().toLowerCase();
  const isFollowUp = /^(?:and\b|what about\b|how about\b|compare (?:them|those|these)\b|tell me more\b|more details\b|which (?:one|of these)\b|na\b|vipi kuhusu\b|hizo je\b|hiyo je\b|nipe maelezo zaidi\b)/i.test(current);
  return isFollowUp ? question : null;
}
