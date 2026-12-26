export type NormalizedSearchHints = {
  cleanedQuery: string;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  veg?: boolean;
  maxEta?: number;
  cuisineHint?: string;
};

const HINGLISH_SYNONYMS: Array<[RegExp, string]> = [
  [/\b(?:meetha|mithai|sweet)\b/gi, "desserts"],
  [/\b(?:nashta|breakfast)\b/gi, "south indian"],
  [/\b(?:chai|snack|snacks|chaat)\b/gi, "chaat"],
  [/\b(?:tadka|masaledar|masala)\b/gi, "curry"],
  [/\b(?:subzi|sabzi)\b/gi, "paneer"],
  [/\b(?:roti|naan)\b/gi, "north indian"],
  [/\b(?:bina\s+pyaz\s+lahsun|satvik)\b/gi, "jain"],
];

export function normalizeHinglishQuery(rawQuery: string): NormalizedSearchHints {
  let text = rawQuery.trim().toLowerCase();
  const hints: NormalizedSearchHints = {
    cleanedQuery: text,
  };

  if (
    /\b(?:kam\s+teekha|less\s+spicy|mild|halka|bland|not\s+spicy)\b/i.test(
      text,
    )
  ) {
    hints.maxSpiceLevel = 2;
    text = text.replace(
      /\b(?:kam\s+teekha|less\s+spicy|mild|halka|bland|not\s+spicy)\b/gi,
      " ",
    );
  } else if (
    /\b(?:teekha|tikha|spicy|mirchi|chatpata|jhatpat\s+spicy)\b/i.test(text)
  ) {
    hints.minSpiceLevel = 3;
    text = text.replace(/\b(?:teekha|tikha|spicy|mirchi|chatpata)\b/gi, " ");
  }
  if (/\b(?:shakahari|pure\s+veg|veg\s+only)\b/i.test(text)) {
    hints.veg = true;
    text = text.replace(/\b(?:shakahari|pure\s+veg|veg\s+only)\b/gi, " ");
  }
  if (/\b(?:jaldi|fast|quick|turant)\b/i.test(text)) {
    hints.maxEta = 30;
    text = text.replace(/\b(?:jaldi|fast|quick|turant)\b/gi, " ");
  }

  for (const [pattern, replacement] of HINGLISH_SYNONYMS) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
    }
  }

  hints.cleanedQuery = text.replace(/\s+/g, " ").trim();
  return hints;
}

export function getMealPeriodIST(now = new Date()): {
  period: "breakfast" | "lunch" | "evening snacks" | "dinner" | "late night";
  hourIST: number;
  suggestion: string;
} {
  const istHour = Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hour12: false,
      timeZone: "Asia/Kolkata",
    }).format(now),
  );

  if (istHour >= 5 && istHour < 11) {
    return {
      period: "breakfast",
      hourIST: istHour,
      suggestion: "Fresh South Indian dosas, idli, or a light morning bite",
    };
  }
  if (istHour >= 11 && istHour < 16) {
    return {
      period: "lunch",
      hourIST: istHour,
      suggestion: "Quick thali, biryani, or healthy lunch bowl under 35 minutes",
    };
  }
  if (istHour >= 16 && istHour < 19) {
    return {
      period: "evening snacks",
      hourIST: istHour,
      suggestion: "Crispy chaat, street snacks, or light desserts",
    };
  }
  if (istHour >= 19 && istHour < 23) {
    return {
      period: "dinner",
      hourIST: istHour,
      suggestion: "Hearty curries, biryanis, or spicy noodles for dinner",
    };
  }
  return {
    period: "late night",
    hourIST: istHour,
    suggestion: "Fast-delivery comfort food or quick bowls open right now",
  };
}
