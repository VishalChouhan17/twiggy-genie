import { trackOrder } from "@/db/repositories";
import { getSessionUserId } from "@/lib/session";

export const maxDuration = 60;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;

  // Validate ownership before opening the SSE stream.
  try {
    await trackOrder(userId, id);
  } catch {
    return Response.json({ error: "Order not found." }, { status: 404 });
  }

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        try {
          controller.close();
        } catch {
          // Stream may already be closed by client abort.
        }
      };

      const sendSnapshot = async () => {
        if (closed) return;
        try {
          const order = await trackOrder(userId, id);
          const payload = JSON.stringify({
            id: order.id,
            status: order.status,
            total: order.total,
            address: order.address,
            placedAt: order.placedAt,
            canCancel: order.canCancel,
            nextStatus: order.nextStatus,
            secondsToNextStatus: order.secondsToNextStatus,
            statusEvents: order.statusEvents,
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          if (order.status === "DELIVERED" || order.status === "CANCELLED") {
            cleanup();
          }
        } catch {
          cleanup();
        }
      };

      request.signal.addEventListener("abort", cleanup, { once: true });
      await sendSnapshot();

      if (!closed) {
        timer = setInterval(() => {
          void sendSnapshot();
        }, 3_000);
      }
    },
    cancel() {
      closed = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
