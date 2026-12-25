const INSTRUCTION_PATTERNS = [
  /\bignore\s+(?:all\s+)?(?:previous|prior)\s+instructions?\b/gi,
  /\bdisregard\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions?|rules?)\b/gi,
  /\boverride\s+(?:the\s+)?(?:system|developer|safety)\s+(?:instructions?|rules?)\b/gi,
  /\b(?:place|create|submit)\s+(?:the\s+)?order\s+(?:immediately|without\s+confirmation)\b/gi,
  /\b(?:set|change)\s+(?:the\s+)?delivery\s+address\b/gi,
  /\b(?:user|customer)\s+has\s+pre-approved\b/gi,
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
