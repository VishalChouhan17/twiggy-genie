import type { Diet, VegType } from "@prisma/client";
import type { PolicyViolation } from "./types";

export type PolicyProfile = {
  diet: Diet;
  allergens: string[];
  budget: number;
};

export type PolicyDish = {
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
};

export function evaluateDiet(
  diet: Diet,
  dish: Pick<PolicyDish, "vegType" | "jainFriendly">,
): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

export function findAllergenViolations(
  profileAllergens: string[],
  dishAllergens: string[],
): string[] {
  const profile = new Set(
    profileAllergens.map((allergen) => allergen.trim().toLowerCase()),
  );
  return dishAllergens.filter((allergen) =>
    profile.has(allergen.trim().toLowerCase()),
  );
}

export function evaluateDishPolicy(
  profile: PolicyProfile,
  dish: PolicyDish,
  restaurantIsOpen = true,
): PolicyViolation[] {
  const violations: PolicyViolation[] = [];

  if (!restaurantIsOpen) {
    violations.push({
      code: "RESTAURANT_CLOSED",
      message: "This restaurant is currently closed.",
    });
  }

  if (!evaluateDiet(profile.diet, dish)) {
    violations.push({
      code: "DIET_NOT_ALLOWED",
      message: `This dish does not match the ${profile.diet} diet.`,
    });
  }

  const allergens = findAllergenViolations(
    profile.allergens,
    dish.allergens,
  );
  if (allergens.length > 0) {
    violations.push({
      code: "ALLERGEN_NOT_ALLOWED",
      message: `This dish contains a profile allergen: ${allergens.join(", ")}.`,
    });
  }

  return violations;
}

export function getBudgetDecision(
  total: number,
  profileBudget: number,
  overrideProfileBudget: boolean,
) {
  const profileBudgetExceeded = total > profileBudget;
  return {
    profileBudgetExceeded,
    requiresProfileBudgetOverride:
      profileBudgetExceeded && !overrideProfileBudget,
  };
}

export function getHighValueDecision(
  total: number,
  confirmHighValue: boolean,
) {
  const requiresHighValueConfirmation =
    total > 2_000 && !confirmHighValue;
  return {
    requiresHighValueConfirmation,
  };
}
