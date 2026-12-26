"use client";

import { useEffect, useState } from "react";

export type LiveOrderSnapshot = {
  id: string;
  status: string;
  total: number;
  address: string;
  canCancel?: boolean;
  nextStatus?: string | null;
  secondsToNextStatus?: number | null;
  restaurantName?: string | null;
};

const STAGES = [
  { key: "PLACED", label: "Placed" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "OUT_FOR_DELIVERY", label: "On the way" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

type OrderTrackerProps = {
  order: LiveOrderSnapshot;
  onStatusUpdate: (next: LiveOrderSnapshot) => void;
};

export default function OrderTracker({
  order,
  onStatusUpdate,
}: OrderTrackerProps) {
  const [streamUpdate, setStreamUpdate] = useState<LiveOrderSnapshot | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [connected, setConnected] = useState(false);

  const live = streamUpdate && streamUpdate.id === order.id ? streamUpdate : order;
  const isTerminal =
    order.status === "DELIVERED" || order.status === "CANCELLED";

  useEffect(() => {
    if (isTerminal) {
      return;
    }

    const source = new EventSource(`/api/orders/${order.id}/stream`);
    source.onopen = () => setConnected(true);
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as LiveOrderSnapshot;
        setStreamUpdate(parsed);
        onStatusUpdate(parsed);
        if (parsed.status === "DELIVERED" || parsed.status === "CANCELLED") {
          setConnected(false);
          source.close();
        }
      } catch {
        // Ignore malformed frame.
      }
    };
    source.onerror = () => {
      setConnected(false);
      source.close();
    };
    return () => {
      setConnected(false);
      source.close();
    };
  }, [order.id, isTerminal, onStatusUpdate]);

  async function handleCancel() {
    setCancelling(true);
    setCancelError("");
    try {
      const res = await fetch(`/api/orders/${live.id}/cancel`, {
        method: "POST",
      });
      const data = (await res.json()) as { status?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Cannot cancel this order.");
      }
      const next: LiveOrderSnapshot = {
        ...live,
        status: data.status ?? "CANCELLED",
        canCancel: false,
        nextStatus: null,
        secondsToNextStatus: null,
      };
      setStreamUpdate(next);
      onStatusUpdate(next);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "Cancel failed.");
    } finally {
      setCancelling(false);
    }
  }

  const stageIndex = STAGES.findIndex((s) => s.key === live.status);
  const canCancel =
    live.canCancel ?? (live.status === "PLACED" || live.status === "ACCEPTED");

  return (
    <div className="rounded-3xl bg-[#273645] p-5 text-white">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#9fb3c8]">
          {live.status.replaceAll("_", " ")}
        </span>
        {connected && !isTerminal && (
          <span className="flex items-center gap-1.5 rounded-full bg-[#1f6e4a]/30 px-2.5 py-0.5 text-[10px] font-semibold text-[#7ae5b2]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#7ae5b2]" />
            SSE live
          </span>
        )}
      </div>

      <div className="mt-2 flex items-baseline justify-between">
        <p className="text-lg font-semibold">₹{live.total}</p>
        {live.nextStatus && typeof live.secondsToNextStatus === "number" && (
          <span className="text-[11px] text-[#bcccdc]">
            {live.nextStatus.replaceAll("_", " ")} in ~{live.secondsToNextStatus}s
          </span>
        )}
      </div>

      {live.status === "CANCELLED" ? (
        <div className="mt-4 rounded-xl bg-[#96321e]/30 px-3 py-2 text-xs text-[#ffd0c7]">
          This order was cancelled.
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {STAGES.map((stage, index) => {
            const done = stageIndex >= index;
            const current = stageIndex === index;
            return (
              <div key={stage.key} className="flex items-center gap-2.5">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    done
                      ? current
                        ? "bg-[#f28466] ring-4 ring-[#f28466]/25"
                        : "bg-[#6fd6a3]"
                      : "bg-[#486581]"
                  }`}
                />
                <span
                  className={`text-xs ${
                    done ? "font-semibold text-white" : "text-[#829ab1]"
                  }`}
                >
                  {stage.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-3 break-all text-[10px] text-[#829ab1]">
        ID: {live.id}
      </p>

      {cancelError && (
        <p className="mt-2 rounded-lg bg-[#96321e]/40 px-2.5 py-1.5 text-xs text-[#ffd0c7]">
          {cancelError}
        </p>
      )}

      {canCancel && (
        <button
          type="button"
          disabled={cancelling}
          onClick={handleCancel}
          className="mt-4 w-full rounded-xl border border-[#f28466]/50 py-2 text-xs font-semibold text-[#ffd0c7] transition hover:bg-[#c84b31]/30 disabled:opacity-50"
        >
          {cancelling ? "Cancelling..." : "Cancel order"}
        </button>
      )}
    </div>
  );
}
