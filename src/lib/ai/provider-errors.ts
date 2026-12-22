/** Return safe user-facing errors without exposing provider response bodies. */
export function getProviderFailure(error: unknown): string {
  const detail = error && typeof error === "object"
    ? error as { status?: unknown; name?: unknown }
    : {};
  if (detail.status === 429) return "SELBU AI imepokea maombi mengi. Jaribu tena baadaye.";
  if (detail.name === "APIConnectionTimeoutError" || detail.name === "TimeoutError") {
    return "SELBU AI imechelewa kujibu. Tafadhali jaribu tena.";
  }
  if (typeof detail.status === "number" && detail.status >= 500) {
    return "Huduma ya SELBU AI haipatikani kwa sasa. Jaribu tena baadaye.";
  }
  return "SELBU AI imeshindwa kukamilisha jibu kwa sasa.";
}
