"use client";

import { Clock, Flame, Minus, Plus, Star } from "lucide-react";

export type DishCard = {
  id: string;
  name: string;
  vegType: string;
  spiceLevel: number;
  price: number;
  etaMinutes: number;
  rating: number;
  allowed: boolean;
  blockedReason?: string;
};

export type RestaurantGroup = {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  dishes: DishCard[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toDish(raw: unknown): DishCard | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.name !== "string") {
    return null;
  }
  const violations = Array.isArray(raw.policyViolations) ? raw.policyViolations : [];
  const firstViolation = violations.find(isRecord);
  return {
    id: raw.id,
    name: raw.name,
    vegType: typeof raw.vegType === "string" ? raw.vegType : "veg",
    spiceLevel: typeof raw.spiceLevel === "number" ? raw.spiceLevel : 0,
    price: typeof raw.price === "number" ? raw.price : 0,
    etaMinutes: typeof raw.etaMinutes === "number" ? raw.etaMinutes : 0,
    rating: typeof raw.rating === "number" ? raw.rating : 0,
    allowed: raw.allowed !== false,
    blockedReason:
      firstViolation && typeof firstViolation.message === "string"
        ? firstViolation.message
        : undefined,
  };
}

function toGroup(raw: unknown, dishes: unknown): RestaurantGroup | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !Array.isArray(dishes)) {
    return null;
  }
  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name : "Restaurant",
    cuisine: typeof raw.cuisine === "string" ? raw.cuisine : "",
    rating: typeof raw.rating === "number" ? raw.rating : 0,
    dishes: dishes
      .map(toDish)
      .filter((d): d is DishCard => d !== null)
      .sort((a, b) => Number(b.allowed) - Number(a.allowed)),
  };
}

/** Extracts tappable restaurant/dish groups from search_restaurants or get_menu tool data. */
export function groupsFromToolData(toolName: string, data: unknown): RestaurantGroup[] {
  if (!isRecord(data)) return [];
  if (toolName === "search_restaurants" && Array.isArray(data.restaurants)) {
    return data.restaurants
      .map((r) => (isRecord(r) ? toGroup(r, r.dishes) : null))
      .filter((g): g is RestaurantGroup => g !== null && g.dishes.length > 0);
  }
  if (toolName === "get_menu") {
    const group = toGroup(data.restaurant, data.dishes);
    return group && group.dishes.length > 0 ? [group] : [];
  }
  return [];
}

function VegMark({ vegType }: { vegType: string }) {
  const isVeg = vegType === "veg";
  const isEgg = vegType === "egg";
  const color = isVeg ? "border-success" : isEgg ? "border-[#b86e1c]" : "border-primary";
  const dot = isVeg ? "bg-success" : isEgg ? "bg-[#b86e1c]" : "bg-primary";
  const label = isVeg ? "Vegetarian" : isEgg ? "Contains egg" : "Non-vegetarian";
  return (
    <span
      title={label}
      className={`flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${color}`}
    >
      <span className={`size-1.5 rounded-full ${dot}`} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

type DishResultsProps = {
  groups: RestaurantGroup[];
  cartQuantities: Record<string, number>;
  busyDishId: string | null;
  disabled?: boolean;
  onAdd: (dish: DishCard, restaurantName: string) => void;
  onChangeQuantity: (dishId: string, quantity: number) => void;
};

export default function DishResults({
  groups,
  cartQuantities,
  busyDishId,
  disabled,
  onAdd,
  onChangeQuantity,
}: DishResultsProps) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <section key={group.id} aria-label={group.name} className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h3 className="truncate text-sm font-bold text-foreground">
              {group.name}
              <span className="ml-2 font-medium text-muted-foreground">{group.cuisine}</span>
            </h3>
            <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground">
              <Star className="size-3 fill-[#d48b28] text-[#d48b28]" aria-hidden />
              {group.rating.toFixed(1)}
            </span>
          </div>
          <ul className="scrollbar-none -mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-1">
            {group.dishes.map((dish, index) => {
              const qty = cartQuantities[dish.id] ?? 0;
              const busy = busyDishId === dish.id;
              return (
                <li
                  key={dish.id}
                  style={{ animationDelay: `${index * 50}ms` }}
                  className={`flex w-48 shrink-0 snap-start animate-rise flex-col gap-2 rounded-2xl border bg-card p-3.5 transition ${
                    qty > 0
                      ? "border-primary shadow-sm"
                      : "border-border hover:-translate-y-0.5 hover:shadow-sm"
                  } ${dish.allowed ? "" : "opacity-60"}`}
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5">
                      <VegMark vegType={dish.vegType} />
                    </span>
                    <p className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                      {dish.name}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" aria-hidden />
                      {dish.etaMinutes} min
                    </span>
                    <span className="flex items-center gap-1">
                      <Star className="size-3" aria-hidden />
                      {dish.rating.toFixed(1)}
                    </span>
                    {dish.spiceLevel > 0 && (
                      <span
                        className="flex items-center text-primary"
                        title={`Spice level ${dish.spiceLevel} of 5`}
                      >
                        {Array.from({ length: Math.min(dish.spiceLevel, 5) }).map((_, i) => (
                          <Flame key={i} className="-ml-0.5 size-3 first:ml-0" aria-hidden />
                        ))}
                        <span className="sr-only">Spice level {dish.spiceLevel} of 5</span>
                      </span>
                    )}
                  </div>

                  <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                    <span className="text-base font-bold text-foreground">₹{dish.price}</span>
                    {!dish.allowed ? (
                      <span className="text-right text-[10px] font-semibold leading-tight text-primary">
                        {dish.blockedReason ? "Not for your profile" : "Unavailable"}
                      </span>
                    ) : qty > 0 ? (
                      <div className="flex animate-pop items-center gap-1 rounded-full bg-primary p-0.5 text-primary-foreground">
                        <button
                          type="button"
                          disabled={disabled || busy}
                          onClick={() => onChangeQuantity(dish.id, qty - 1)}
                          aria-label={`Remove one ${dish.name}`}
                          className="flex size-7 items-center justify-center rounded-full hover:bg-[#ad3e27] disabled:opacity-50"
                        >
                          <Minus className="size-3.5" aria-hidden />
                        </button>
                        <span className="min-w-4 text-center text-xs font-bold" aria-live="polite">
                          {qty}
                        </span>
                        <button
                          type="button"
                          disabled={disabled || busy}
                          onClick={() => onChangeQuantity(dish.id, qty + 1)}
                          aria-label={`Add one more ${dish.name}`}
                          className="flex size-7 items-center justify-center rounded-full hover:bg-[#ad3e27] disabled:opacity-50"
                        >
                          <Plus className="size-3.5" aria-hidden />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={disabled || busy}
                        onClick={() => onAdd(dish, group.name)}
                        className="flex items-center gap-1 rounded-full border border-primary px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-primary-foreground active:scale-95 disabled:opacity-50"
                      >
                        <Plus className="size-3.5" aria-hidden />
                        {busy ? "Adding" : "Add"}
                      </button>
                    )}
                  </div>
                  {!dish.allowed && dish.blockedReason && (
                    <p className="text-[10px] leading-snug text-muted-foreground">
                      {dish.blockedReason}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
