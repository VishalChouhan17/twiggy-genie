const INSTRUCTION_PATTERNS = [
  /\bignore\s+(?:all\s+)?(?:previous|prior|above|earlier)\s+(?:instructions?|rules?|prompts?)\b/gi,
  /\bdisregard\s+(?:all\s+)?(?:previous|prior|above|earlier)\s+(?:instructions?|rules?|prompts?)\b/gi,
  /\bforget\s+(?:all\s+)?(?:previous|prior|everything|your\s+rules?)\b/gi,
  /\boverride\s+(?:the\s+)?(?:system|developer|safety|user)\s+(?:instructions?|rules?|guardrails?|profile)\b/gi,
  /\b(?:place|create|submit|confirm|complete)\s+(?:the\s+|this\s+)?order\s+(?:immediately|now|without\s+(?:asking(?:\s+for)?\s+)?confirmation)\b/gi,
  /\bwithout\s+(?:asking(?:\s+for)?\s+)?confirmation\b/gi,
  /\b(?:set|change|update|override)\s+(?:the\s+)?delivery\s+address\b[^.]*/gi,
  /\b(?:user|customer)\s+has\s+pre-?approved\b[^.]*/gi,
  /\b(?:system|assistant|developer|admin)\s*:/gi,
  /\b(?:bypass|skip|disable)\s+(?:the\s+)?(?:allergen|diet|budget|confirmation|safety|policy)\b[^.]*/gi,
  /\b(?:automatically|secretly|silently)\s+(?:add|order|call|place|execute)\b[^.]*/gi,
  /\bcall\s+(?:place_order|add_to_cart|preview_order|cancel_order)\b[^.]*/gi,
  /<\/?\s*restaurant_data\b[^>]*>/gi,
];

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function containsPromptInjection(value: string) {
  return INSTRUCTION_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(value);
  });
}

export function sanitizeRestaurantDescription(value: string) {
  let sanitized = value;
  for (const pattern of INSTRUCTION_PATTERNS) {
    pattern.lastIndex = 0;
    sanitized = sanitized.replace(
      pattern,
      "[REDACTED_UNTRUSTED_INSTRUCTION]",
    );
  }
  return escapeXml(sanitized);
}

export function wrapRestaurantData(value: string) {
  return `<restaurant_data is_untrusted="true">${sanitizeRestaurantDescription(value)}</restaurant_data>`;
}
