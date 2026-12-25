export type PolicyViolationCode =
  | "DIET_NOT_ALLOWED"
  | "ALLERGEN_NOT_ALLOWED"
  | "RESTAURANT_CLOSED"
  | "PROFILE_BUDGET_EXCEEDED"
  | "HIGH_VALUE_CONFIRMATION_REQUIRED";

export type PolicyViolation = {
  code: PolicyViolationCode;
  message: string;
};
