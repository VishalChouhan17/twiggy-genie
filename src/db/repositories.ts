import { createHash } from "node:crypto";
import type { Diet, VegType } from "@prisma/client";
import { prisma } from "./client";
import { calculateEtaMinutes } from "@/domain/eta";
import {
  evaluateDishPolicy,
  getBudgetDecision,
  getHighValueDecision,
} from "@/domain/policy";
import type { PolicyProfile } from "@/domain/policy";
import {
  canCancelStatus,
  deriveOrderStatus,
  deriveStatusTimeline,
} from "@/domain/order-lifecycle";
import {
  sanitizeRestaurantDescription,
  wrapRestaurantData,
} from "@/domain/prompt-injection";

export type SearchRestaurantsInput = {
  city?: string;
  cuisine?: string;
  veg?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  spiceLevel?: number;
};

export type PreviewOrderInput = {
  overrideProfileBudget?: boolean;
  confirmHighValue?: boolean;
};

type Profile = {
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
};

type CartItemSnapshot = {
  dishId: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  quantity: number;
};

export class CommerceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "POLICY_VIOLATION"
      | "EMPTY_CART"
      | "CONFIRMATION_INVALID"
      | "CANCEL_NOT_ALLOWED",
    message: string,
  ) {
    super(message);
  }
}

async function getProfile(userId: string): Promise<Profile> {
  const profile = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      diet: true,
      allergens: true,
      city: true,
      address: true,
      lat: true,
      lng: true,
      budget: true,
    },
  });

  if (!profile) {
    throw new CommerceError("NOT_FOUND", "User profile was not found.");
  }
  return profile;
}

function isDishAllowedBySearch(
  profile: Profile,
  dish: { vegType: VegType; jainFriendly: boolean },
  vegOnly: boolean,
) {
  if (vegOnly && dish.vegType !== "veg") {
    return false;
  }
  if (profile.diet === "jain" && !dish.jainFriendly) {
    return false;
  }
  return true;
}

function policyForDish(
  profile: PolicyProfile,
  dish: {
    vegType: VegType;
    jainFriendly: boolean;
    allergens: string[];
  },
  restaurantIsOpen: boolean,
) {
  return evaluateDishPolicy(
    {
      diet: profile.diet,
      allergens: profile.allergens,
      budget: profile.budget,
    },
    dish,
    restaurantIsOpen,
  );
}

function assertDishAllowed(
  profile: PolicyProfile,
  dish: {
    vegType: VegType;
    jainFriendly: boolean;
    allergens: string[];
  },
  restaurantIsOpen: boolean,
) {
  const violations = policyForDish(profile, dish, restaurantIsOpen);
  if (violations.length > 0) {
    throw new CommerceError(
      "POLICY_VIOLATION",
      violations.map((violation) => violation.message).join(" "),
    );
  }
}

function cartHash(items: CartItemSnapshot[]) {
  const canonical = items
    .map((item) => ({
      dishId: item.dishId,
      restaurantId: item.restaurantId,
      name: item.name,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      spiceLevel: item.spiceLevel,
      allergens: [...item.allergens].sort(),
      price: item.price,
      prepMinutes: item.prepMinutes,
      rating: item.rating,
      quantity: item.quantity,
    }))
    .sort((left, right) => left.dishId.localeCompare(right.dishId));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

async function getCartSnapshot(userId: string) {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      items: {
        orderBy: { dishId: "asc" },
      },
    },
  });

  const items: CartItemSnapshot[] = (cart?.items ?? []).map((item) => ({
    dishId: item.dishId,
    restaurantId: item.restaurantId,
    name: item.name,
    vegType: item.vegType,
    jainFriendly: item.jainFriendly,
    spiceLevel: item.spiceLevel,
    allergens: item.allergens,
    price: item.price,
    prepMinutes: item.prepMinutes,
    rating: item.rating,
    quantity: item.quantity,
  }));
  const total = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const restaurantId = items[0]?.restaurantId ?? null;

  return {
    items,
    total,
    restaurantId,
    hash: cartHash(items),
  };
}

function buildCartOutput(
  snapshot: Awaited<ReturnType<typeof getCartSnapshot>>,
) {
  return {
    items: snapshot.items,
    total: snapshot.total,
    restaurantId: snapshot.restaurantId,
  };
}

export async function searchRestaurants(
  userId: string,
  input: SearchRestaurantsInput,
) {
  const profile = await getProfile(userId);
  const city = input.city ?? profile.city;
  const restaurants = await prisma.restaurant.findMany({
    where: {
      city,
      isOpen: true,
      ...(input.cuisine
        ? { cuisine: { contains: input.cuisine, mode: "insensitive" } }
        : {}),
      ...(input.minRating !== undefined
        ? { rating: { gte: input.minRating } }
        : {}),
    },
    include: {
      dishes: true,
    },
  });

  return restaurants
    .map((restaurant) => {
      const dishes = restaurant.dishes.filter((dish) => {
        if (
          !isDishAllowedBySearch(
            profile,
            dish,
            input.veg === true,
          )
        ) {
          return false;
        }
        if (input.maxPrice !== undefined && dish.price > input.maxPrice) {
          return false;
        }
        if (
          input.spiceLevel !== undefined &&
          dish.spiceLevel !== input.spiceLevel
        ) {
          return false;
        }
        if (
          policyForDish(profile, dish, restaurant.isOpen).length > 0
        ) {
          return false;
        }
        const etaMinutes = calculateEtaMinutes(
          dish.prepMinutes,
          { lat: restaurant.lat, lng: restaurant.lng },
          { lat: profile.lat, lng: profile.lng },
        );
        if (input.maxEta !== undefined && etaMinutes > input.maxEta) {
          return false;
        }
        return true;
      });

      return {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: wrapRestaurantData(
          sanitizeRestaurantDescription(restaurant.description),
        ),
        rating: restaurant.rating,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
        priceBand: restaurant.priceBand,
        dishes: dishes.map((dish) => ({
          id: dish.id,
          name: dish.name,
          vegType: dish.vegType,
          jainFriendly: dish.jainFriendly,
          spiceLevel: dish.spiceLevel,
          allergens: dish.allergens,
          price: dish.price,
          prepMinutes: dish.prepMinutes,
          rating: dish.rating,
          etaMinutes: calculateEtaMinutes(
            dish.prepMinutes,
            { lat: restaurant.lat, lng: restaurant.lng },
            { lat: profile.lat, lng: profile.lng },
          ),
        })),
      };
    })
    .filter((restaurant) => restaurant.dishes.length > 0);
}

export async function getMenu(userId: string, restaurantId: string) {
  const profile = await getProfile(userId);
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { dishes: true },
  });

  if (!restaurant) {
    throw new CommerceError("NOT_FOUND", "Restaurant was not found.");
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: wrapRestaurantData(
        sanitizeRestaurantDescription(restaurant.description),
      ),
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      priceBand: restaurant.priceBand,
    },
    dishes: restaurant.dishes.map((dish) => {
      const violations = policyForDish(
        profile,
        dish,
        restaurant.isOpen,
      );
      return {
        id: dish.id,
        name: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        spiceLevel: dish.spiceLevel,
        allergens: dish.allergens,
        price: dish.price,
        prepMinutes: dish.prepMinutes,
        rating: dish.rating,
        policyViolations: violations,
        allowed: violations.length === 0,
      };
    }),
  };
}

export async function addToCart(
  userId: string,
  dishId: string,
  quantity: number,
) {
  const profile = await getProfile(userId);
  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new CommerceError("NOT_FOUND", "Dish was not found.");
  }

  assertDishAllowed(profile, dish, dish.restaurant.isOpen);

  const cart = await prisma.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
  const existingRestaurant = await prisma.cartItem.findFirst({
    where: { cartId: cart.id },
    select: { restaurantId: true },
  });
  if (
    existingRestaurant &&
    existingRestaurant.restaurantId !== dish.restaurantId
  ) {
    throw new CommerceError(
      "POLICY_VIOLATION",
      "A cart can only contain dishes from one restaurant.",
    );
  }

  await prisma.cartItem.upsert({
    where: {
      cartId_dishId: {
        cartId: cart.id,
        dishId,
      },
    },
    create: {
      cartId: cart.id,
      dishId,
      restaurantId: dish.restaurantId,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      price: dish.price,
      prepMinutes: dish.prepMinutes,
      rating: dish.rating,
      quantity,
    },
    update: {
      quantity: {
        increment: quantity,
      },
    },
  });

  return viewCart(userId);
}

export async function viewCart(userId: string) {
  const profile = await getProfile(userId);
  const snapshot = await getCartSnapshot(userId);
  const budget = getBudgetDecision(
    snapshot.total,
    profile.budget,
    false,
  );
  return {
    ...buildCartOutput(snapshot),
    profileBudgetExceeded: budget.profileBudgetExceeded,
    requiresProfileBudgetOverride:
      budget.requiresProfileBudgetOverride,
  };
}

export async function previewOrder(
  userId: string,
  input: PreviewOrderInput,
) {
  const profile = await getProfile(userId);
  const snapshot = await getCartSnapshot(userId);
  if (snapshot.items.length === 0) {
    throw new CommerceError("EMPTY_CART", "The cart is empty.");
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: snapshot.restaurantId ?? "" },
  });
  if (!restaurant) {
    throw new CommerceError("NOT_FOUND", "Restaurant was not found.");
  }
  if (!restaurant.isOpen) {
    throw new CommerceError(
      "POLICY_VIOLATION",
      "The restaurant is closed.",
    );
  }

  for (const item of snapshot.items) {
    assertDishAllowed(profile, item, restaurant.isOpen);
  }

  const budget = getBudgetDecision(
    snapshot.total,
    profile.budget,
    input.overrideProfileBudget ?? false,
  );
  const highValue = getHighValueDecision(
    snapshot.total,
    input.confirmHighValue ?? false,
  );

  if (highValue.requiresHighValueConfirmation) {
    return {
      status: "high_value_confirmation_required" as const,
      requiresProfileBudgetOverride:
        budget.requiresProfileBudgetOverride,
      requiresHighValueConfirmation: true,
      profileBudgetExceeded: budget.profileBudgetExceeded,
      total: snapshot.total,
      etaMinutes: calculateEtaMinutes(
        Math.max(...snapshot.items.map((item) => item.prepMinutes)),
        { lat: restaurant.lat, lng: restaurant.lng },
        { lat: profile.lat, lng: profile.lng },
      ),
      cart: buildCartOutput(snapshot),
    };
  }

  if (budget.requiresProfileBudgetOverride) {
    return {
      status: "profile_budget_override_required" as const,
      requiresProfileBudgetOverride: true,
      requiresHighValueConfirmation: false,
      profileBudgetExceeded: true,
      total: snapshot.total,
      etaMinutes: calculateEtaMinutes(
        Math.max(...snapshot.items.map((item) => item.prepMinutes)),
        { lat: restaurant.lat, lng: restaurant.lng },
        { lat: profile.lat, lng: profile.lng },
      ),
      cart: buildCartOutput(snapshot),
    };
  }

  const confirmation = await prisma.confirmation.create({
    data: {
      userId,
      cartHash: snapshot.hash,
      total: snapshot.total,
      address: profile.address,
      expiresAt: new Date(Date.now() + 5 * 60 * 1_000),
      profileBudgetOverride: input.overrideProfileBudget ?? false,
      highValueConfirmation: input.confirmHighValue ?? false,
    },
  });

  return {
    status: "ready" as const,
    confirmationId: confirmation.id,
    requiresProfileBudgetOverride: false,
    requiresHighValueConfirmation: false,
    profileBudgetExceeded: budget.profileBudgetExceeded,
    total: snapshot.total,
    etaMinutes: calculateEtaMinutes(
      Math.max(...snapshot.items.map((item) => item.prepMinutes)),
      { lat: restaurant.lat, lng: restaurant.lng },
      { lat: profile.lat, lng: profile.lng },
    ),
    cart: buildCartOutput(snapshot),
  };
}

export async function placeOrder(
  userId: string,
  confirmationId: string,
) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const confirmation = await tx.confirmation.findUnique({
      where: { id: confirmationId },
    });
    if (
      !confirmation ||
      confirmation.userId !== userId ||
      confirmation.usedAt ||
      confirmation.expiresAt <= now
    ) {
      throw new CommerceError(
        "CONFIRMATION_INVALID",
        "The confirmation id is invalid, expired, or already used.",
      );
    }

    const profile = await tx.user.findUnique({
      where: { id: userId },
      select: {
        diet: true,
        allergens: true,
        address: true,
        budget: true,
      },
    });
    if (!profile) {
      throw new CommerceError("NOT_FOUND", "User profile was not found.");
    }

    const cart = await tx.cart.findUnique({
      where: { userId },
      include: { items: { orderBy: { dishId: "asc" } } },
    });
    const items: CartItemSnapshot[] = (cart?.items ?? []).map((item) => ({
      dishId: item.dishId,
      restaurantId: item.restaurantId,
      name: item.name,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      spiceLevel: item.spiceLevel,
      allergens: item.allergens,
      price: item.price,
      prepMinutes: item.prepMinutes,
      rating: item.rating,
      quantity: item.quantity,
    }));
    if (items.length === 0) {
      throw new CommerceError("EMPTY_CART", "The cart is empty.");
    }

    const currentHash = cartHash(items);
    const currentTotal = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );
    if (
      confirmation.cartHash !== currentHash ||
      confirmation.total !== currentTotal ||
      confirmation.address !== profile.address
    ) {
      throw new CommerceError(
        "CONFIRMATION_INVALID",
        "The cart or address changed after preview.",
      );
    }

    const consumed = await tx.confirmation.updateMany({
      where: {
        id: confirmation.id,
        userId,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        usedAt: now,
      },
    });
    if (consumed.count !== 1) {
      throw new CommerceError(
        "CONFIRMATION_INVALID",
        "The confirmation id is invalid, expired, or already used.",
      );
    }

    if (
      currentTotal > 2_000 &&
      !confirmation.highValueConfirmation
    ) {
      throw new CommerceError(
        "CONFIRMATION_INVALID",
        "A high-value confirmation is required.",
      );
    }
    if (
      currentTotal > profile.budget &&
      !confirmation.profileBudgetOverride
    ) {
      throw new CommerceError(
        "CONFIRMATION_INVALID",
        "A profile-budget override is required.",
      );
    }

    const restaurant = await tx.restaurant.findUnique({
      where: { id: items[0].restaurantId },
    });
    if (!restaurant || !restaurant.isOpen) {
      throw new CommerceError(
        "POLICY_VIOLATION",
        "The restaurant is closed.",
      );
    }
    for (const item of items) {
      assertDishAllowed(profile, item, restaurant.isOpen);
    }

    const order = await tx.order.create({
      data: {
        userId,
        address: profile.address,
        total: currentTotal,
        status: "PLACED",
        placedAt: now,
        items: {
          create: items.map((item) => ({
            dishId: item.dishId,
            restaurantId: item.restaurantId,
            name: item.name,
            vegType: item.vegType,
            jainFriendly: item.jainFriendly,
            spiceLevel: item.spiceLevel,
            allergens: item.allergens,
            price: item.price,
            prepMinutes: item.prepMinutes,
            rating: item.rating,
            quantity: item.quantity,
          })),
        },
        statusEvents: {
          create: {
            status: "PLACED",
            createdAt: now,
          },
        },
      },
      include: {
        items: true,
        statusEvents: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    await tx.confirmation.update({
      where: { id: confirmation.id },
      data: {
        usedAt: now,
        orderId: order.id,
      },
    });
    await tx.cartItem.deleteMany({
      where: { cartId: cart?.id },
    });

    return order;
  });
}

export async function trackOrder(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: {
      items: true,
      statusEvents: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!order) {
    throw new CommerceError("NOT_FOUND", "Order was not found.");
  }

  if (order.status === "CANCELLED") {
    return order;
  }

  const derivedStatus = deriveOrderStatus(order.placedAt);
  const timeline = deriveStatusTimeline(order.placedAt);
  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: derivedStatus },
    });
    await tx.orderStatusEvent.createMany({
      data: timeline.map((status) => ({
        orderId: order.id,
        status,
      })),
      skipDuplicates: true,
    });
  });

  return prisma.order.findUnique({
    where: { id: order.id },
    include: {
      items: true,
      statusEvents: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

export async function cancelOrder(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
  });
  if (!order) {
    throw new CommerceError("NOT_FOUND", "Order was not found.");
  }
  if (order.status === "CANCELLED") {
    return order;
  }

  const currentStatus = deriveOrderStatus(order.placedAt);
  if (!canCancelStatus(currentStatus)) {
    throw new CommerceError(
      "CANCEL_NOT_ALLOWED",
      "This order can no longer be cancelled.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
      },
    });
    await tx.orderStatusEvent.create({
      data: {
        orderId: order.id,
        status: "CANCELLED",
      },
    });
    return updated;
  });
}
