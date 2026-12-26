export const DEFAULT_GEMINI_MODEL = "gemini-3-flash-preview";
export const FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";

// Models observed to hang >15s or return 404 on Google AI Studio streaming APIs.
const UNAVAILABLE_OR_HANGING_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
]);

export function resolveGeminiModel(): string {
  const configured = process.env.GOOGLE_AI_MODEL?.trim();
  if (!configured) {
    return DEFAULT_GEMINI_MODEL;
  }
  if (
    UNAVAILABLE_OR_HANGING_MODELS.has(configured) &&
    process.env.ALLOW_UNVERIFIED_MODEL !== "true"
  ) {
    console.warn(
      `Configured GOOGLE_AI_MODEL "${configured}" is known to hang or return 404 on streaming; using "${DEFAULT_GEMINI_MODEL}" instead. Set ALLOW_UNVERIFIED_MODEL=true to override.`,
    );
    return DEFAULT_GEMINI_MODEL;
  }
  return configured;
}

export function getGeminiModelCandidates(): string[] {
  const primary = resolveGeminiModel();
  const candidates = [primary, DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODEL];
  return [...new Set(candidates)];
}
