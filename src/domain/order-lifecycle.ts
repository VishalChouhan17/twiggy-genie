import type { OrderStatus } from "@prisma/client";

export const STATUS_THRESHOLDS_SECONDS = {
  ACCEPTED: 30,
  PREPARING: 90,
  OUT_FOR_DELIVERY: 180,
  DELIVERED: 300,
} as const;

export function deriveOrderStatus(
  placedAt: Date,
  now = new Date(),
): Exclude<OrderStatus, "CANCELLED"> {
  const elapsedSeconds = Math.max(
    0,
    Math.floor((now.getTime() - placedAt.getTime()) / 1_000),
  );

  if (elapsedSeconds >= STATUS_THRESHOLDS_SECONDS.DELIVERED) {
    return "DELIVERED";
  }
  if (elapsedSeconds >= STATUS_THRESHOLDS_SECONDS.OUT_FOR_DELIVERY) {
    return "OUT_FOR_DELIVERY";
  }
  if (elapsedSeconds >= STATUS_THRESHOLDS_SECONDS.PREPARING) {
    return "PREPARING";
  }
  if (elapsedSeconds >= STATUS_THRESHOLDS_SECONDS.ACCEPTED) {
    return "ACCEPTED";
  }
  return "PLACED";
}

export function deriveStatusTimeline(
  placedAt: Date,
  now = new Date(),
): Array<Exclude<OrderStatus, "CANCELLED">> {
  const current = deriveOrderStatus(placedAt, now);
  const timeline: Array<Exclude<OrderStatus, "CANCELLED">> = ["PLACED"];

  if (
    current === "ACCEPTED" ||
    current === "PREPARING" ||
    current === "OUT_FOR_DELIVERY" ||
    current === "DELIVERED"
  ) {
    timeline.push("ACCEPTED");
  }
  if (
    current === "PREPARING" ||
    current === "OUT_FOR_DELIVERY" ||
    current === "DELIVERED"
  ) {
    timeline.push("PREPARING");
  }
  if (current === "OUT_FOR_DELIVERY" || current === "DELIVERED") {
    timeline.push("OUT_FOR_DELIVERY");
  }
  if (current === "DELIVERED") {
    timeline.push("DELIVERED");
  }

  return timeline;
}

export function canCancelStatus(status: OrderStatus) {
  return status === "PLACED" || status === "ACCEPTED";
}
