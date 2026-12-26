import type { OrderStatus } from "@prisma/client";

export const STATUS_THRESHOLDS_SECONDS = {
  ACCEPTED: 30,
  PREPARING: 90,
  OUT_FOR_DELIVERY: 180,
  DELIVERED: 300,
} as const;

export const ORDER_STAGE_SEQUENCE: Array<Exclude<OrderStatus, "CANCELLED">> = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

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
  const currentIndex = ORDER_STAGE_SEQUENCE.indexOf(current);
  return ORDER_STAGE_SEQUENCE.slice(0, currentIndex + 1);
}

export function getStatusTimestamp(
  placedAt: Date,
  status: Exclude<OrderStatus, "CANCELLED">,
): Date {
  if (status === "PLACED") {
    return placedAt;
  }
  return new Date(placedAt.getTime() + STATUS_THRESHOLDS_SECONDS[status] * 1_000);
}

export function getNextStatusInfo(
  placedAt: Date,
  now = new Date(),
): {
  nextStatus: Exclude<OrderStatus, "CANCELLED"> | null;
  secondsToNextStatus: number | null;
} {
  const current = deriveOrderStatus(placedAt, now);
  const currentIndex = ORDER_STAGE_SEQUENCE.indexOf(current);
  if (currentIndex === ORDER_STAGE_SEQUENCE.length - 1) {
    return { nextStatus: null, secondsToNextStatus: null };
  }
  const nextStatus = ORDER_STAGE_SEQUENCE[currentIndex + 1];
  const elapsedSeconds = Math.max(
    0,
    Math.floor((now.getTime() - placedAt.getTime()) / 1_000),
  );
  const threshold =
    nextStatus === "PLACED" ? 0 : STATUS_THRESHOLDS_SECONDS[nextStatus];
  return {
    nextStatus,
    secondsToNextStatus: Math.max(0, threshold - elapsedSeconds),
  };
}

export function canCancelStatus(status: OrderStatus) {
  return status === "PLACED" || status === "ACCEPTED";
}
