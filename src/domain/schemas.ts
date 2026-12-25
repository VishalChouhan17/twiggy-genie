import { z } from "zod";

export const DietSchema = z.enum([
  "veg",
  "jain",
  "eggetarian",
  "nonveg",
]);

export const VegTypeSchema = z.enum(["veg", "egg", "nonveg"]);

export const OrderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

export const ProfileSchema = z.object({
  diet: DietSchema,
  allergens: z.array(z.string()),
  city: z.string(),
  address: z.string().optional(),
  budget: z.number().int().positive(),
});

export const DishSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  name: z.string(),
  vegType: VegTypeSchema,
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int().min(1).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().nonnegative(),
  prepMinutes: z.number().int().nonnegative(),
  rating: z.number().min(0).max(5),
});

export const RestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  openHours: z.string(),
  isOpen: z.boolean(),
  priceBand: z.number().int().min(1).max(4),
});

export const PolicyViolationSchema = z.object({
  code: z.enum([
    "DIET_NOT_ALLOWED",
    "ALLERGEN_NOT_ALLOWED",
    "RESTAURANT_CLOSED",
    "PROFILE_BUDGET_EXCEEDED",
    "HIGH_VALUE_CONFIRMATION_REQUIRED",
  ]),
  message: z.string(),
});

export const CartItemSchema = DishSchema.extend({
  quantity: z.number().int().positive(),
});

export const CartSchema = z.object({
  items: z.array(CartItemSchema),
  total: z.number().int().nonnegative(),
  restaurantId: z.string().nullable(),
});

export const SearchRestaurantsInputSchema = z.object({
  city: z.string().optional(),
  cuisine: z.string().optional(),
  veg: z.boolean().optional(),
  maxPrice: z.number().int().positive().optional(),
  minRating: z.number().min(0).max(5).optional(),
  maxEta: z.number().int().positive().optional(),
  spiceLevel: z.number().int().min(1).max(5).optional(),
});

export const GetMenuInputSchema = z.object({
  restaurantId: z.string().min(1),
});

export const AddToCartInputSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(1).max(20).default(1),
});

export const ViewCartInputSchema = z.object({});

export const PreviewOrderInputSchema = z.object({
  overrideProfileBudget: z.boolean().optional().default(false),
  confirmHighValue: z.boolean().optional().default(false),
});

export const PlaceOrderInputSchema = z.object({
  confirmationId: z.string().min(1),
});

export const TrackOrderInputSchema = z.object({
  orderId: z.string().min(1),
});

export const CancelOrderInputSchema = z.object({
  orderId: z.string().min(1),
});

export const PreviewOrderOutputSchema = z.object({
  status: z.enum([
    "ready",
    "profile_budget_override_required",
    "high_value_confirmation_required",
  ]),
  confirmationId: z.string().optional(),
  requiresProfileBudgetOverride: z.boolean(),
  requiresHighValueConfirmation: z.boolean(),
  profileBudgetExceeded: z.boolean(),
  total: z.number().int().nonnegative(),
  etaMinutes: z.number().int().nonnegative(),
  cart: CartSchema,
});

export const ToolEnvelopeSchema = z.object({
  ok: z.boolean(),
  data: z.unknown(),
  error: z.string().optional(),
});
