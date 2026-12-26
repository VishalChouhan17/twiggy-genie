"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  type UIMessagePart,
  type UIDataTypes,
  type UITools,
} from "ai";
import { useEffect, useMemo, useState } from "react";
import { ToolEnvelopeSchema } from "@/domain/schemas";

type CartItem = {
  name: string;
  quantity: number;
  price: number;
};

type CartState = {
  items: CartItem[];
  total: number;
  restaurantId: string | null;
  profileBudgetExceeded?: boolean;
};

type OrderState = {
  id: string;
  status: string;
  total: number;
  address: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toolData(output: unknown) {
  const parsed = ToolEnvelopeSchema.safeParse(output);
  if (!parsed.success) {
    return null;
  }
  return parsed.data.data;
}

function cartFromData(data: unknown): CartState | null {
  if (!isRecord(data)) {
    return null;
  }
  const source = isRecord(data.cart) ? data.cart : data;
  if (!Array.isArray(source.items) || typeof source.total !== "number") {
    return null;
  }
  const items = source.items.filter(isRecord).map((item) => ({
    name: typeof item.name === "string" ? item.name : "Dish",
    quantity:
      typeof item.quantity === "number" ? item.quantity : 1,
    price: typeof item.price === "number" ? item.price : 0,
  }));
  return {
    items,
    total: source.total,
    restaurantId:
      typeof source.restaurantId === "string"
        ? source.restaurantId
        : null,
    profileBudgetExceeded:
      typeof data.profileBudgetExceeded === "boolean"
        ? data.profileBudgetExceeded
        : undefined,
  };
}

function orderFromData(data: unknown): OrderState | null {
  if (
    !isRecord(data) ||
    typeof data.id !== "string" ||
    typeof data.status !== "string" ||
    typeof data.total !== "number"
  ) {
    return null;
  }
  return {
    id: data.id,
    status: data.status,
    total: data.total,
    address: typeof data.address === "string" ? data.address : "",
  };
}

function toolName(type: string, toolName?: string) {
  if (type === "dynamic-tool") {
    return toolName ?? "tool";
  }
  return type.startsWith("tool-") ? type.slice(5) : "tool";
}

type ToolPart = UIMessagePart<UIDataTypes, UITools> & {
  type: `tool-${string}` | "dynamic-tool";
  state: string;
  input?: unknown;
  output?: unknown;
  toolName?: string;
};

function isToolPart(
  part: UIMessagePart<UIDataTypes, UITools>,
): part is ToolPart {
  return (
    part.type === "dynamic-tool" ||
    part.type.startsWith("tool-")
  );
}

export default function GenieChat() {
  const [input, setInput] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const { messages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
    }),
  });

  useEffect(() => {
    let active = true;
    async function startDemoSession() {
      try {
        const response = await fetch("/api/eval/token", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            diet: "veg",
            allergens: ["peanut"],
            city: "Bengaluru",
            budget: 500,
          }),
        });
        if (!response.ok) {
          throw new Error("Unable to start the demo session.");
        }
        if (active) {
          setAuthReady(true);
        }
      } catch (error) {
        if (active) {
          setAuthError(
            error instanceof Error
              ? error.message
              : "Unable to start the demo session.",
          );
        }
      }
    }
    void startDemoSession();
    return () => {
      active = false;
    };
  }, []);

  const toolState = useMemo(() => {
    let nextCart: CartState | null = null;
    let nextOrder: OrderState | null = null;
    for (const message of messages) {
      for (const part of message.parts) {
        if (!isToolPart(part)) {
          continue;
        }
        const data = toolData(part.output);
        const parsedCart = cartFromData(data);
        if (parsedCart) {
          nextCart = parsedCart;
        }
        const parsedOrder = orderFromData(data);
        if (parsedOrder) {
          nextOrder = parsedOrder;
        }
      }
    }
    return { cart: nextCart, order: nextOrder };
  }, [messages]);

  const cart = toolState.cart;
  const order = toolState.order;

  const toolParts = useMemo(
    () =>
      messages.flatMap((message) =>
        message.parts.filter(
          (part) => isToolPart(part),
        ),
      ),
    [messages],
  );

  return (
    <main className="min-h-screen bg-[#f4f1ea] text-[#1f2933]">
      <div className="mx-auto grid min-h-screen max-w-[1500px] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="flex min-h-screen flex-col border-r border-[#d7d0c4]">
          <header className="flex items-center justify-between border-b border-[#d7d0c4] px-6 py-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#b44b32]">
                Twiggy Genie
              </p>
              <h1 className="mt-1 text-2xl font-semibold">
                What should we order?
              </h1>
            </div>
            <span className="rounded-full bg-[#dff0e5] px-3 py-1 text-xs font-semibold text-[#276746]">
              MCP live
            </span>
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-8">
            {messages.length === 0 && (
              <div className="max-w-xl rounded-3xl bg-white p-6 shadow-sm">
                <p className="text-lg font-medium">
                  Try: “Order something spicy under ₹300, no peanuts, I’m vegetarian.”
                </p>
                {!authReady && !authError && (
                  <p className="mt-3 text-sm text-[#68727d]">
                    Starting your demo profile...
                  </p>
                )}
                {authError && (
                  <p className="mt-3 text-sm text-[#a13b27]">
                    {authError}
                  </p>
                )}
                <p className="mt-3 text-sm text-[#68727d]">
                  Genie will search, enforce your profile, preview the cart,
                  and wait for your explicit yes before placing an order.
                </p>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.role === "user"
                    ? "ml-auto max-w-[80%] rounded-3xl bg-[#1f2933] px-5 py-3 text-white"
                    : "max-w-[85%]"
                }
              >
                {message.parts.map((part, index) => {
                  if (part.type === "text") {
                    return (
                      <p
                        key={`${message.id}-${index}`}
                        className="whitespace-pre-wrap text-[15px] leading-7"
                      >
                        {part.text}
                      </p>
                    );
                  }
                  if (isToolPart(part)) {
                    const name =
                      part.type === "dynamic-tool"
                        ? toolName(part.type, part.toolName)
                        : toolName(part.type);
                    return (
                      <details
                        key={`${message.id}-${index}`}
                        className="mt-3 rounded-2xl border border-[#ded7cc] bg-white p-4 text-sm"
                      >
                        <summary className="cursor-pointer font-semibold">
                          Tool: {name} · {part.state}
                        </summary>
                        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap text-xs text-[#52606d]">
                          {JSON.stringify(
                            {
                              input: part.input,
                              output: part.output,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                    );
                  }
                  return null;
                })}
              </div>
            ))}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (
                !input.trim() ||
                status !== "ready" ||
                !authReady
              ) {
                return;
              }
              sendMessage({ text: input });
              setInput("");
            }}
            className="border-t border-[#d7d0c4] bg-[#f4f1ea] p-5"
          >
            <div className="flex gap-3">
              <input
                value={input}
                onChange={(event) => setInput(event.target.value)}
                disabled={status !== "ready" || !authReady}
                placeholder="Ask Genie for food..."
                className="flex-1 rounded-2xl border border-[#c9c1b5] bg-white px-5 py-4 outline-none focus:border-[#b44b32]"
              />
              <button
                type="submit"
                disabled={
                  status !== "ready" || !authReady || !input.trim()
                }
                className="rounded-2xl bg-[#b44b32] px-6 py-4 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Send
              </button>
            </div>
          </form>
        </section>

        <aside className="min-h-screen bg-[#1f2933] p-6 text-white">
          <h2 className="text-xl font-semibold">Live cart</h2>
          {cart ? (
            <div className="mt-5 rounded-3xl bg-white p-5 text-[#1f2933]">
              {cart.items.map((item, index) => (
                <div
                  key={`${item.name}-${index}`}
                  className="flex justify-between border-b border-[#eee9e2] py-3"
                >
                  <span>
                    {item.quantity} × {item.name}
                  </span>
                  <span>₹{item.price * item.quantity}</span>
                </div>
              ))}
              <div className="flex justify-between pt-4 text-lg font-semibold">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
              {cart.profileBudgetExceeded && (
                <p className="mt-3 rounded-xl bg-[#fff1e8] p-3 text-sm text-[#8a3d28]">
                  This exceeds your profile budget.
                </p>
              )}
            </div>
          ) : (
            <p className="mt-5 text-sm text-[#c9d1d9]">
              Your cart preview will appear here.
            </p>
          )}

          <h2 className="mt-10 text-xl font-semibold">Order status</h2>
          {order ? (
            <div className="mt-5 rounded-3xl bg-[#31404f] p-5">
              <p className="text-xs uppercase tracking-wider text-[#c9d1d9]">
                {order.status}
              </p>
              <p className="mt-2 text-lg font-semibold">₹{order.total}</p>
              <p className="mt-2 break-all text-xs text-[#c9d1d9]">
                {order.id}
              </p>
            </div>
          ) : (
            <p className="mt-5 text-sm text-[#c9d1d9]">
              No active order yet.
            </p>
          )}

          <div className="mt-10 rounded-3xl border border-[#566270] p-5">
            <p className="text-xs uppercase tracking-wider text-[#c9d1d9]">
              Tool trace
            </p>
            <p className="mt-2 text-2xl font-semibold">{toolParts.length}</p>
            <p className="mt-1 text-sm text-[#c9d1d9]">
              MCP calls in this conversation
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
