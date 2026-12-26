"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  type UIMessagePart,
  type UIDataTypes,
  type UITools,
} from "ai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ShieldCheck,
  Radio,
  Sparkles,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ArrowUp,
  UtensilsCrossed,
  Wallet,
  Clock3,
  Flame,
  CheckCircle2,
  AlertTriangle,
  X,
  UserRound,
} from "lucide-react";
import { getMealPeriodIST } from "@/domain/hinglish";
import { ToolEnvelopeSchema } from "@/domain/schemas";
import AuthModal, { type UserProfile } from "./components/auth-modal";
import McpConnectModal from "./components/mcp-connect-modal";
import OrderTracker, {
  type LiveOrderSnapshot,
} from "./components/order-tracker";

type CartItem = {
  dishId: string;
  name: string;
  quantity: number;
  price: number;
};

type CartState = {
  items: CartItem[];
  total: number;
  restaurantId: string | null;
  restaurantName?: string | null;
  etaMinutes?: number;
  profileBudgetExceeded?: boolean;
  requiresHighValueConfirmation?: boolean;
};

type PastOrder = LiveOrderSnapshot & {
  placedAt: string;
  items: Array<{ dishId: string; name: string; quantity: number; price: number }>;
};

type SpeechRecognitionResultEvent = {
  results: ArrayLike<{ 0: { transcript: string } }>;
};

type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function extractToolEnvelope(output: unknown): {
  ok: boolean;
  data: unknown;
  error?: string;
} | null {
  if (!output) return null;
  const direct = ToolEnvelopeSchema.safeParse(output);
  if (direct.success) {
    return direct.data;
  }
  if (isRecord(output) && "structuredContent" in output) {
    const wrapped = ToolEnvelopeSchema.safeParse(output.structuredContent);
    if (wrapped.success) {
      return wrapped.data;
    }
  }
  if (isRecord(output) && Array.isArray(output.content)) {
    const firstText = output.content.find(
      (item) => isRecord(item) && item.type === "text" && typeof item.text === "string",
    );
    if (isRecord(firstText) && typeof firstText.text === "string") {
      try {
        const parsed = JSON.parse(firstText.text) as unknown;
        return {
          ok: output.isError !== true,
          data: parsed,
          error: output.isError === true ? firstText.text : undefined,
        };
      } catch {
        return {
          ok: output.isError !== true,
          data: null,
          error: firstText.text,
        };
      }
    }
  }
  return null;
}

function cartFromData(data: unknown): CartState | null {
  if (!isRecord(data)) return null;
  const source = isRecord(data.cart) ? data.cart : data;
  if (!Array.isArray(source.items) || typeof source.total !== "number") {
    return null;
  }
  const items = source.items.filter(isRecord).map((item) => ({
    dishId: typeof item.dishId === "string" ? item.dishId : "",
    name: typeof item.name === "string" ? item.name : "Dish",
    quantity: typeof item.quantity === "number" ? item.quantity : 1,
    price: typeof item.price === "number" ? item.price : 0,
  }));
  return {
    items,
    total: source.total,
    restaurantId:
      typeof source.restaurantId === "string" ? source.restaurantId : null,
    restaurantName:
      typeof data.restaurantName === "string" ? data.restaurantName : null,
    etaMinutes:
      typeof data.etaMinutes === "number" ? data.etaMinutes : undefined,
    profileBudgetExceeded:
      typeof data.profileBudgetExceeded === "boolean"
        ? data.profileBudgetExceeded
        : undefined,
    requiresHighValueConfirmation:
      typeof data.requiresHighValueConfirmation === "boolean"
        ? data.requiresHighValueConfirmation
        : source.total > 2000,
  };
}

function orderFromData(data: unknown): LiveOrderSnapshot | null {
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
    canCancel: typeof data.canCancel === "boolean" ? data.canCancel : undefined,
    nextStatus:
      typeof data.nextStatus === "string" || data.nextStatus === null
        ? data.nextStatus
        : undefined,
    secondsToNextStatus:
      typeof data.secondsToNextStatus === "number"
        ? data.secondsToNextStatus
        : undefined,
    restaurantName:
      typeof data.restaurantName === "string" ? data.restaurantName : null,
  };
}

function getToolName(type: string, name?: string) {
  if (type === "dynamic-tool") return name ?? "tool";
  return type.startsWith("tool-") ? type.slice(5) : "tool";
}

function summarizeToolResult(
  name: string,
  output: unknown,
): { label: string; ok: boolean } {
  const envelope = extractToolEnvelope(output);
  if (!envelope) return { label: "Processing...", ok: true };
  if (!envelope.ok) {
    return {
      label: envelope.error ? `Blocked: ${envelope.error}` : "Tool error",
      ok: false,
    };
  }
  const data = envelope.data;
  if (name === "search_restaurants" && isRecord(data)) {
    const count = Array.isArray(data.restaurants) ? data.restaurants.length : 0;
    return { label: `Found ${count} matching restaurants`, ok: true };
  }
  if (name === "get_menu" && isRecord(data) && Array.isArray(data.dishes)) {
    const allowed = data.dishes.filter((d) => isRecord(d) && d.allowed === true).length;
    return { label: `${allowed}/${data.dishes.length} safe dishes`, ok: true };
  }
  if (
    name === "add_to_cart" ||
    name === "update_cart_item" ||
    name === "remove_from_cart" ||
    name === "view_cart"
  ) {
    const cart = cartFromData(data);
    if (cart) {
      return {
        label: `Cart: ${cart.items.length} item${cart.items.length === 1 ? "" : "s"} · ₹${cart.total}`,
        ok: true,
      };
    }
  }
  if (name === "clear_cart") {
    return { label: "Cart cleared", ok: true };
  }
  if (name === "preview_order" && isRecord(data)) {
    if (data.status === "high_value_confirmation_required") {
      return { label: `High-value confirm needed · ₹${data.total}`, ok: true };
    }
    if (data.status === "profile_budget_override_required") {
      return { label: `Above profile budget · ₹${data.total}`, ok: true };
    }
    return {
      label: `Preview ready · ₹${data.total} · ~${data.etaMinutes} min`,
      ok: true,
    };
  }
  if (name === "place_order" && isRecord(data)) {
    return { label: `Order placed · ₹${data.total}`, ok: true };
  }
  if (name === "track_order" && isRecord(data)) {
    return { label: `Status: ${String(data.status)}`, ok: true };
  }
  if (name === "cancel_order" && isRecord(data)) {
    return { label: `Cancelled order`, ok: true };
  }
  if (name === "list_orders" && Array.isArray(data)) {
    return { label: `${data.length} recent orders`, ok: true };
  }
  return { label: "Done", ok: true };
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
  return part.type === "dynamic-tool" || part.type.startsWith("tool-");
}

export default function GenieChat() {
  const [input, setInput] = useState("");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showMcpModal, setShowMcpModal] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<"cart" | "orders">("cart");
  const [manualCart, setManualCart] = useState<{
    toolCount: number;
    cart: CartState | null;
  } | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<{
    toolCount: number;
    order: LiveOrderSnapshot;
  } | null>(null);
  const [pastOrders, setPastOrders] = useState<PastOrder[]>([]);
  const [cartBusy, setCartBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [directPreview, setDirectPreview] = useState<{
    toolCount: number;
    mode: "none" | "ready" | "budget" | "high_value";
    confirmationId: string | null;
    total: number | null;
    etaMinutes: number | null;
  } | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastSpokenIdRef = useRef<string>("");

  const [mealContext, setMealContext] = useState<ReturnType<
    typeof getMealPeriodIST
  > | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setMealContext(getMealPeriodIST());
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const { messages, sendMessage, status, error: chatError, setMessages } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
    }),
  });

  async function refreshCartAndOrders(toolCountSnapshot = 0) {
    try {
      const [cartRes, ordersRes] = await Promise.all([
        fetch("/api/cart"),
        fetch("/api/orders?limit=8"),
      ]);
      if (cartRes.ok) {
        const cartData = (await cartRes.json()) as unknown;
        setManualCart({
          toolCount: toolCountSnapshot,
          cart: cartFromData(cartData),
        });
      }
      if (ordersRes.ok) {
        const ordersData = (await ordersRes.json()) as { orders?: PastOrder[] };
        const list = ordersData.orders ?? [];
        setPastOrders(list);
        if (
          list[0] &&
          list[0].status !== "DELIVERED" &&
          list[0].status !== "CANCELLED"
        ) {
          setSelectedOrder((prev) =>
            prev ? prev : { toolCount: toolCountSnapshot, order: list[0] },
          );
        }
      }
    } catch {
      // Ignore transient refresh failure.
    }
  }

  useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const res = await fetch("/api/auth/session");
        if (res.ok) {
          const data = (await res.json()) as { profile: UserProfile | null };
          if (data.profile && active) {
            setProfile(data.profile);
            await refreshCartAndOrders();
          }
        }
      } finally {
        if (active) setProfileLoading(false);
      }
    }
    void loadSession();
    return () => {
      active = false;
    };
  }, []);

  const toolState = useMemo(() => {
    let nextCart: CartState | null | undefined = undefined;
    let nextOrder: LiveOrderSnapshot | null = null;
    let awaitingYes = false;
    let lastPreviewTotal: number | null = null;
    let lastPreviewEta: number | null = null;
    let lastConfirmationId: string | null = null;
    let lastPreviewMode: "none" | "ready" | "budget" | "high_value" = "none";
    let toolCount = 0;

    for (const message of messages) {
      for (const part of message.parts) {
        if (!isToolPart(part)) continue;
        toolCount += 1;
        const name =
          part.type === "dynamic-tool"
            ? getToolName(part.type, part.toolName)
            : getToolName(part.type);
        const envelope = extractToolEnvelope(part.output);
        if (!envelope || !envelope.ok) continue;

        if (name === "clear_cart") {
          nextCart = { items: [], total: 0, restaurantId: null };
          awaitingYes = false;
          lastPreviewMode = "none";
          lastConfirmationId = null;
          continue;
        }
        if (name === "place_order") {
          const ord = orderFromData(envelope.data);
          if (ord) {
            nextOrder = ord;
            nextCart = { items: [], total: 0, restaurantId: null };
            awaitingYes = false;
            lastPreviewMode = "none";
            lastConfirmationId = null;
          }
          continue;
        }
        if (name === "track_order" || name === "cancel_order") {
          const ord = orderFromData(envelope.data);
          if (ord) nextOrder = ord;
          continue;
        }
        const parsedCart = cartFromData(envelope.data);
        if (parsedCart) {
          nextCart = parsedCart;
        }
        if (name === "preview_order" && isRecord(envelope.data)) {
          lastPreviewTotal =
            typeof envelope.data.total === "number" ? envelope.data.total : null;
          lastPreviewEta =
            typeof envelope.data.etaMinutes === "number"
              ? envelope.data.etaMinutes
              : null;
          if (envelope.data.status === "ready") {
            awaitingYes = true;
            lastPreviewMode = "ready";
            lastConfirmationId =
              typeof envelope.data.confirmationId === "string"
                ? envelope.data.confirmationId
                : null;
          } else if (envelope.data.status === "high_value_confirmation_required") {
            awaitingYes = false;
            lastPreviewMode = "high_value";
            lastConfirmationId = null;
          } else if (envelope.data.status === "profile_budget_override_required") {
            awaitingYes = false;
            lastPreviewMode = "budget";
            lastConfirmationId = null;
          }
        }
      }
    }

    return {
      cart: nextCart,
      order: nextOrder,
      awaitingYes,
      lastPreviewMode,
      lastPreviewTotal,
      lastPreviewEta,
      lastConfirmationId,
      toolCount,
    };
  }, [messages]);

  const cart =
    manualCart && manualCart.toolCount >= toolState.toolCount
      ? manualCart.cart
      : toolState.cart !== undefined
        ? toolState.cart
        : manualCart?.cart ?? null;

  const activeOrder =
    selectedOrder && selectedOrder.toolCount >= toolState.toolCount
      ? selectedOrder.order
      : toolState.order ?? selectedOrder?.order ?? null;

  const handleOrderStatusUpdate = useCallback(
    (next: LiveOrderSnapshot) => {
      setSelectedOrder((prev) => ({
        toolCount: Math.max(prev?.toolCount ?? 0, toolState.toolCount),
        order:
          prev && prev.order.id === next.id ? { ...prev.order, ...next } : next,
      }));
    },
    [toolState.toolCount],
  );

  useEffect(() => {
    if (status === "ready" && profile && toolState.order) {
      void fetch("/api/orders?limit=8")
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { orders?: PastOrder[] } | null) => {
          if (data?.orders) setPastOrders(data.orders);
        })
        .catch(() => {});
    }
  }, [status, profile, toolState.order]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    if (!voiceReply || status !== "ready") return;
    const last = [...messages].reverse().find((m) => m.role === "assistant");
    if (!last || last.id === lastSpokenIdRef.current) return;
    const text = last.parts
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    if (text && typeof window !== "undefined" && "speechSynthesis" in window) {
      lastSpokenIdRef.current = last.id;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 400));
      utterance.lang = "en-IN";
      window.speechSynthesis.speak(utterance);
    }
  }, [messages, status, voiceReply]);

  function startVoiceInput() {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      alert("Voice input is not supported in this browser. Try Chrome or Edge.");
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const recognition = new SpeechCtor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  async function updateManualQuantity(dishId: string, quantity: number) {
    if (!dishId) return;
    setCartBusy(true);
    try {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dishId, quantity }),
      });
      if (res.ok) {
        setManualCart({
          toolCount: toolState.toolCount,
          cart: cartFromData(await res.json()),
        });
        setDirectPreview({
          toolCount: toolState.toolCount,
          mode: "none",
          confirmationId: null,
          total: null,
          etaMinutes: null,
        });
      }
    } finally {
      setCartBusy(false);
    }
  }

  async function clearManualCart() {
    setCartBusy(true);
    try {
      const res = await fetch("/api/cart", { method: "DELETE" });
      if (res.ok) {
        setManualCart({
          toolCount: toolState.toolCount,
          cart: cartFromData(await res.json()),
        });
      }
    } finally {
      setCartBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setProfile(null);
    setManualCart(null);
    setSelectedOrder(null);
    setPastOrders([]);
    setMessages([]);
    setShowProfileModal(false);
  }

  const effectivePreview =
    directPreview && directPreview.toolCount >= toolState.toolCount
      ? directPreview
      : {
          toolCount: toolState.toolCount,
          mode: toolState.lastPreviewMode,
          confirmationId: toolState.lastConfirmationId,
          total: toolState.lastPreviewTotal,
          etaMinutes: toolState.lastPreviewEta,
        };

  function appendSystemNote(userText: string, assistantText: string) {
    const nowId = String(Date.now());
    setMessages((prev) => [
      ...prev,
      {
        id: `user-${nowId}`,
        role: "user",
        parts: [{ type: "text", text: userText }],
      },
      {
        id: `assistant-${nowId}`,
        role: "assistant",
        parts: [{ type: "text", text: assistantText }],
      },
    ]);
  }

  async function handleDirectPreview(options?: {
    overrideProfileBudget?: boolean;
    confirmHighValue?: boolean;
    label?: string;
  }) {
    if (actionBusy || !profile) return;
    setActionBusy(true);
    setActionError("");
    try {
      const res = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          overrideProfileBudget: options?.overrideProfileBudget ?? false,
          confirmHighValue: options?.confirmHighValue ?? false,
        }),
      });
      const data = (await res.json()) as {
        status?: "ready" | "profile_budget_override_required" | "high_value_confirmation_required";
        confirmationId?: string;
        total?: number;
        etaMinutes?: number;
        address?: string;
        restaurantName?: string;
        cart?: {
          items?: Array<{ name: string; quantity: number; price: number }>;
          total?: number;
          restaurantId?: string | null;
        };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Unable to preview order.");
      }
      if (data.cart) {
        setManualCart({
          toolCount: toolState.toolCount,
          cart: cartFromData(data),
        });
      }
      const mode =
        data.status === "ready"
          ? "ready"
          : data.status === "high_value_confirmation_required"
            ? "high_value"
            : "budget";
      setDirectPreview({
        toolCount: toolState.toolCount,
        mode,
        confirmationId: data.confirmationId ?? null,
        total: data.total ?? null,
        etaMinutes: data.etaMinutes ?? null,
      });
      const itemLines = (data.cart?.items ?? [])
        .map((i) => `• ${i.quantity}× ${i.name} (₹${i.price * i.quantity})`)
        .join("\n");
      const summary =
        mode === "ready"
          ? `Order preview from **${data.restaurantName ?? "restaurant"}**:\n${itemLines}\n\nTotal: ₹${data.total} · ETA: ~${data.etaMinutes} min · Deliver to: ${data.address ?? profile.city}\n\nClick **Yes, place order** (or reply **yes**) to confirm.`
          : mode === "high_value"
            ? `This order totals **₹${data.total}**, which is above **₹2,000**. Please click **Confirm above ₹2,000** for your second explicit confirmation.`
            : `This order totals **₹${data.total}**, above your profile budget of **₹${profile.budget}**. Click **Proceed above budget** to continue.`;
      appendSystemNote(options?.label ?? "Preview my order", summary);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDirectPlaceOrder() {
    if (actionBusy || !profile) return;
    if (!effectivePreview.confirmationId) {
      await handleDirectPreview({ label: "Preview my order" });
      return;
    }
    setActionBusy(true);
    setActionError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmationId: effectivePreview.confirmationId }),
      });
      const data = (await res.json()) as {
        id?: string;
        status?: string;
        total?: number;
        address?: string;
        restaurantName?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Unable to place order.");
      }
      const placed = orderFromData(data);
      if (placed) {
        setSelectedOrder({ toolCount: toolState.toolCount, order: placed });
      }
      setManualCart({
        toolCount: toolState.toolCount,
        cart: { items: [], total: 0, restaurantId: null },
      });
      setDirectPreview({
        toolCount: toolState.toolCount,
        mode: "none",
        confirmationId: null,
        total: null,
        etaMinutes: null,
      });
      appendSystemNote(
        "Yes, place my order.",
        `Order placed from **${data.restaurantName ?? "restaurant"}**!\n• Order ID: ${data.id}\n• Total: ₹${data.total}\n• Status: ${data.status}\n\nLive SSE tracking is now running in the right panel.`,
      );
      void fetch("/api/orders?limit=8")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { orders?: PastOrder[] } | null) => {
          if (d?.orders) setPastOrders(d.orders);
        })
        .catch(() => {});
    } catch (err) {
      const message = err instanceof Error ? err.message : "Order placement failed.";
      setActionError(message);
      if (message.toLowerCase().includes("confirmation")) {
        setDirectPreview({
          toolCount: toolState.toolCount,
          mode: "none",
          confirmationId: null,
          total: null,
          etaMinutes: null,
        });
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDirectCancelPreview() {
    if (actionBusy) return;
    setActionBusy(true);
    setActionError("");
    try {
      await clearManualCart();
      setDirectPreview({
        toolCount: toolState.toolCount,
        mode: "none",
        confirmationId: null,
        total: null,
        etaMinutes: null,
      });
      appendSystemNote("Cancel and clear my cart.", "Okay, I cleared your cart.");
    } finally {
      setActionBusy(false);
    }
  }

  function submitPrompt(text: string) {
    if (!text.trim() || status !== "ready" || !profile) return;
    setActionError("");
    sendMessage({ text: text.trim() });
    setInput("");
  }

  const quickPrompts = [
    `Order something spicy under ₹300 that arrives in 30 minutes`,
    `Kuch teekha aur jaldi mangwana hai under ₹350`,
    mealContext?.suggestion ??
      `Quick veg meal or biryani bowl under 35 minutes`,
    `Something nice`,
  ];

  return (
    <main className="min-h-screen bg-[#f7f5f0] text-[color:var(--ink-800)]">
      {!profileLoading && !profile && (
        <AuthModal
          mode="auth"
          initialProfile={null}
          onSuccess={(nextProfile) => {
            setProfile(nextProfile);
            void refreshCartAndOrders();
          }}
        />
      )}

      {showProfileModal && profile && (
        <AuthModal
          mode="profile"
          initialProfile={profile}
          onSuccess={(nextProfile) => {
            setProfile(nextProfile);
            setShowProfileModal(false);
            void refreshCartAndOrders();
          }}
          onLogout={handleLogout}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showMcpModal && (
        <McpConnectModal onClose={() => setShowMcpModal(false)} />
      )}

      <div className="mx-auto grid min-h-screen max-w-[1560px] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px]">
        <section className="flex min-h-screen flex-col border-r border-sand-200">
          <header className="glass-header sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-sand-200 px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-flame-500 to-flame-700 text-white shadow-md">
                <Flame className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[11px] font-bold tracking-[0.22em] text-flame-600 uppercase">
                  Twiggy Genie
                </p>
                <h1 className="font-display mt-0.5 text-lg font-bold sm:text-xl">
                  Safe AI food ordering over MCP
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile && (
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="flex items-center gap-2 rounded-full border border-sand-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-ink-800 shadow-xs transition hover:border-flame-500 hover:shadow-sm"
                >
                  <UserRound className="h-3.5 w-3.5 text-flame-600" />
                  <span className="capitalize">{profile.diet}</span> · {profile.city} · ₹{profile.budget}
                  {profile.allergens.length > 0 && (
                    <span className="text-flame-600">
                      · No {profile.allergens.join(", ")}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowMcpModal(true)}
                className="flex items-center gap-1.5 rounded-full bg-leaf-50 px-3.5 py-1.5 text-xs font-semibold text-leaf-700 ring-1 ring-leaf-500/30 transition hover:bg-leaf-100"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf-500 opacity-70" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-leaf-600" />
                </span>
                Connect MCP
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-6 sm:px-8">
            {messages.length === 0 && (
              <div className="mx-auto mt-2 max-w-2xl space-y-6">
                <div className="anim-fade-up relative overflow-hidden rounded-[28px] bg-ink-900 p-7 text-white shadow-lg sm:p-9">
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-flame-500/25 blur-3xl"
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -bottom-28 -left-10 h-56 w-56 rounded-full bg-leaf-500/20 blur-3xl"
                  />
                  <div className="relative">
                    <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90">
                      {mealContext ? (
                        <>
                          <Clock3 className="h-3.5 w-3.5 text-flame-400" />
                          Good {mealContext.period} · {mealContext.hourIST}:00 IST
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5 text-flame-400" />
                          Twiggy Genie · Live MCP Agent
                        </>
                      )}
                    </div>
                    <h2 className="mt-4 font-display text-3xl leading-tight font-bold sm:text-4xl">
                      What are you
                      <br />
                      craving today?
                    </h2>
                    <p className="mt-3 max-w-md text-sm leading-6 text-ink-200">
                      Genie talks directly to your live{" "}
                      <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-white">
                        /mcp
                      </code>{" "}
                      server. Every dish check, allergen block, diet guardrail,
                      ₹2,000 double-confirm, and single-use confirmation ID is
                      enforced in server code.
                    </p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {[
                        { icon: ShieldCheck, label: "Allergen guards" },
                        { icon: Wallet, label: "Budget control" },
                        { icon: Radio, label: "Live SSE tracking" },
                      ].map(({ icon: Icon, label }) => (
                        <span
                          key={label}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-white/85"
                        >
                          <Icon className="h-3.5 w-3.5 text-flame-400" />
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {quickPrompts.map((prompt, index) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={!profile}
                      onClick={() => submitPrompt(prompt)}
                      className={`anim-fade-up anim-delay-${Math.min(index + 1, 4)} card-surface group flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm text-ink-800 transition hover:border-flame-500 hover:bg-flame-50 disabled:opacity-50`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-flame-100 text-flame-600 transition group-hover:bg-flame-500 group-hover:text-white">
                        <UtensilsCrossed className="h-4 w-4" />
                      </span>
                      <span className="leading-6">“{prompt}”</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={`anim-fade-up ${
                  message.role === "user"
                    ? "ml-auto max-w-[82%]"
                    : "max-w-[88%] space-y-2.5"
                }`}
              >
                {message.parts.map((part, index) => {
                  if (part.type === "text") {
                    return (
                      <div
                        key={`${message.id}-${index}`}
                        className={
                          message.role === "user"
                            ? "rounded-3xl rounded-br-md bg-ink-900 px-5 py-3 text-[15px] leading-7 text-white shadow-md"
                            : "rounded-3xl rounded-bl-md card-surface px-5 py-3.5 text-[15px] leading-7 whitespace-pre-wrap text-ink-800"
                        }
                      >
                        {part.text}
                      </div>
                    );
                  }
                  if (isToolPart(part)) {
                    const name =
                      part.type === "dynamic-tool"
                        ? getToolName(part.type, part.toolName)
                        : getToolName(part.type);
                    const summary = summarizeToolResult(name, part.output);
                    const running = part.state !== "output-available";
                    return (
                      <details
                        key={`${message.id}-${index}`}
                        className="card-surface anim-pop-in group overflow-hidden rounded-2xl text-xs"
                      >
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 font-medium transition hover:bg-flame-50/60">
                          <span className="flex min-w-0 items-center gap-2">
                            {summary.ok ? (
                              running ? (
                                <span className="flex h-4 w-4 items-center justify-center">
                                  <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
                                </span>
                              ) : (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-leaf-600" />
                              )
                            ) : (
                              <AlertTriangle className="h-4 w-4 shrink-0 text-flame-600" />
                            )}
                            <code className="font-semibold text-ink-800">
                              {name}
                            </code>
                            {running && (
                              <span className="shimmer-text text-[11px] font-semibold">
                                running...
                              </span>
                            )}
                          </span>
                          <span className="flex items-center gap-2">
                            <span
                              className={`truncate ${
                                summary.ok ? "text-ink-400" : "font-medium text-flame-600"
                              }`}
                            >
                              {summary.label}
                            </span>
                            <span className="text-ink-300 transition group-open:rotate-180">
                              ▾
                            </span>
                          </span>
                        </summary>
                        <pre className="nice-scroll max-h-72 overflow-auto border-t border-sand-200 bg-[#f7f4ee] p-3 text-[11px] text-ink-500">
                          {JSON.stringify(
                            { input: part.input, output: part.output },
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

            {status === "submitted" || status === "streaming" ? (
              <div className="anim-fade-up card-surface inline-flex items-center gap-2.5 rounded-3xl rounded-bl-md px-5 py-3.5">
                <span className="flex items-center gap-1">
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-flame-500" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-flame-500" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-flame-500" />
                </span>
                <span className="text-xs font-medium text-ink-500">
                  Genie is thinking with MCP tools...
                </span>
              </div>
            ) : null}

            {chatError && (
              <div className="anim-fade-up flex items-start justify-between gap-3 rounded-2xl border border-[color:var(--danger-border)] bg-[color:var(--danger-bg)] px-4 py-3 text-sm text-[color:var(--danger-text)]">
                <span>
                  {chatError.message ||
                    "Genie encountered an error. Please try again."}
                </span>
                <button
                  type="button"
                  onClick={() => setMessages((prev) => prev)}
                  className="shrink-0 opacity-60 transition hover:opacity-100"
                  aria-label="Dismiss"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {(status === "ready" && effectivePreview.mode !== "none") || actionError ? (
            <div className="anim-fade-up flex flex-wrap items-center gap-2 border-t border-sand-200 bg-white px-6 py-3 shadow-[0_-4px_16px_-12px_rgba(25,31,39,0.25)]">
              {actionError && (
                <span className="flex w-full items-center gap-1.5 text-xs font-semibold text-[color:var(--danger-text)]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {actionError}
                </span>
              )}
              {effectivePreview.mode === "ready" && (
                <>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-500">
                    <CheckCircle2 className="h-4 w-4 text-leaf-600" />
                    Preview ready (₹{effectivePreview.total}):
                  </span>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleDirectPlaceOrder()}
                    className="rounded-full bg-leaf-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-leaf-700 active:scale-95 disabled:opacity-50"
                  >
                    {actionBusy ? "Placing order..." : "Yes, place order"}
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleDirectCancelPreview()}
                    className="rounded-full border border-sand-300 bg-white px-4 py-1.5 text-xs font-semibold text-ink-400 transition hover:bg-sand-100 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </>
              )}
              {effectivePreview.mode === "high_value" && (
                <>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[color:var(--danger-text)]">
                    <AlertTriangle className="h-4 w-4" />
                    Above ₹2,000 (₹{effectivePreview.total}) — confirm explicitly:
                  </span>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void handleDirectPreview({
                        confirmHighValue: true,
                        overrideProfileBudget: true,
                        label: "Confirm high-value order above ₹2,000",
                      })
                    }
                    className="rounded-full bg-flame-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-flame-700 active:scale-95 disabled:opacity-50"
                  >
                    {actionBusy ? "Updating preview..." : "Confirm above ₹2,000"}
                  </button>
                </>
              )}
              {effectivePreview.mode === "budget" && (
                <>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[color:var(--amber-700)]">
                    <Wallet className="h-4 w-4" />
                    Above your profile budget (₹{effectivePreview.total}):
                  </span>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void handleDirectPreview({
                        overrideProfileBudget: true,
                        label: "Proceed above my profile budget",
                      })
                    }
                    className="rounded-full bg-[color:var(--amber-600)] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[color:var(--amber-700)] active:scale-95 disabled:opacity-50"
                  >
                    {actionBusy ? "Updating preview..." : "Proceed above budget"}
                  </button>
                </>
              )}
            </div>
          ) : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              submitPrompt(input);
            }}
            className="border-t border-sand-200 bg-[#f7f5f0] px-5 py-4 sm:px-6"
          >
            <div
              className={`flex items-center gap-2.5 rounded-3xl border bg-white p-2 pl-2.5 shadow-sm transition ${
                listening ? "border-flame-500 ring-4 ring-flame-100" : "border-sand-200 focus-within:border-flame-500 focus-within:ring-4 focus-within:ring-flame-100"
              }`}
            >
              <button
                type="button"
                onClick={startVoiceInput}
                title="Voice order (English / Hinglish)"
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition ${
                  listening
                    ? "ping-ring relative bg-flame-500 text-white"
                    : "bg-sand-100 text-ink-700 hover:bg-flame-100 hover:text-flame-600"
                }`}
              >
                {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>
              <input
                value={input}
                onChange={(event) => setInput(event.target.value)}
                disabled={status !== "ready" || !profile}
                placeholder="Order in English or Hinglish... e.g. 'make it two' or 'swap for less spicy'"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-300 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setVoiceReply((v) => !v)}
                title="Toggle spoken replies"
                className={`hidden h-11 shrink-0 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold transition sm:flex ${
                  voiceReply
                    ? "bg-leaf-50 text-leaf-700 ring-1 ring-leaf-500/30"
                    : "bg-sand-100 text-ink-400 hover:bg-sand-200"
                }`}
              >
                {voiceReply ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
                {voiceReply ? "On" : "Off"}
              </button>
              <button
                type="submit"
                disabled={status !== "ready" || !profile || !input.trim()}
                aria-label="Send message"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-flame-600 text-white shadow-md transition hover:bg-flame-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowUp className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] text-ink-300">
              Every order is policy-checked server-side · diet, allergens,
              budget, and ₹2,000 double confirmation
            </p>
          </form>
        </section>

        <aside className="dark-scroll flex min-h-screen flex-col overflow-y-auto bg-ink-900 p-6 text-white">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink-700 p-1">
            <button
              type="button"
              onClick={() => setSidebarTab("cart")}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                sidebarTab === "cart"
                  ? "bg-white text-ink-900 shadow-sm"
                  : "text-ink-200 hover:text-white"
              }`}
            >
              Live Cart {cart && cart.items.length > 0 ? `(${cart.items.length})` : ""}
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("orders")}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                sidebarTab === "orders"
                  ? "bg-white text-ink-900 shadow-sm"
                  : "text-ink-200 hover:text-white"
              }`}
            >
              Orders {pastOrders.length > 0 ? `(${pastOrders.length})` : ""}
            </button>
          </div>

          {sidebarTab === "cart" ? (
            <div className="mt-5 flex-1 space-y-6">
              {cart && cart.items.length > 0 ? (
                <div className="anim-pop-in rounded-3xl bg-white p-5 text-ink-800 shadow-lg">
                  {cart.restaurantName && (
                    <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-flame-600 uppercase">
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                      {cart.restaurantName}
                    </p>
                  )}
                  <div className="mt-2 divide-y divide-sand-100">
                    {cart.items.map((item, index) => (
                      <div
                        key={`${item.dishId || item.name}-${index}`}
                        className="flex items-center justify-between gap-2 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {item.name}
                          </p>
                          <p className="text-xs text-ink-400">
                            ₹{item.price} each
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={cartBusy || !item.dishId}
                            onClick={() =>
                              updateManualQuantity(item.dishId, item.quantity - 1)
                            }
                            className="h-6 w-6 rounded-full bg-sand-100 text-xs font-bold text-ink-700 transition hover:bg-sand-200 active:scale-90 disabled:opacity-40"
                          >
                            -
                          </button>
                          <span className="w-5 text-center text-xs font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={cartBusy || !item.dishId}
                            onClick={() =>
                              updateManualQuantity(item.dishId, item.quantity + 1)
                            }
                            className="h-6 w-6 rounded-full bg-sand-100 text-xs font-bold text-ink-700 transition hover:bg-sand-200 active:scale-90 disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                        <span className="text-sm font-semibold">
                          ₹{item.price * item.quantity}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between border-t border-sand-200 pt-4 text-base font-semibold">
                    <span>Total</span>
                    <span>₹{cart.total}</span>
                  </div>
                  {typeof cart.etaMinutes === "number" && cart.etaMinutes > 0 && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-400">
                      <Clock3 className="h-3.5 w-3.5" />
                      Estimated delivery: ~{cart.etaMinutes} min
                    </p>
                  )}
                  {cart.requiresHighValueConfirmation && (
                    <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-[color:var(--danger-bg)] p-3 text-xs font-medium text-[color:var(--danger-text)]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Above ₹2,000 — requires a second explicit confirmation.
                    </p>
                  )}
                  {cart.profileBudgetExceeded &&
                    !cart.requiresHighValueConfirmation && (
                      <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-amber-50 p-3 text-xs font-medium text-[color:var(--amber-700)]">
                        <Wallet className="h-3.5 w-3.5 shrink-0" />
                        Exceeds your profile budget (₹{profile?.budget}).
                      </p>
                    )}
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      disabled={status !== "ready" || actionBusy}
                      onClick={() => void handleDirectPreview()}
                      className="flex-1 rounded-xl bg-flame-600 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-flame-700 active:scale-[0.98] disabled:opacity-50"
                    >
                      {actionBusy ? "Loading..." : "Preview order"}
                    </button>
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={clearManualCart}
                      className="rounded-xl border border-sand-300 px-3 py-2 text-xs font-semibold text-ink-400 transition hover:bg-sand-100"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl border border-dashed border-ink-500 p-6 text-center text-sm text-ink-300">
                  Your cart is empty. Ask Genie for something tasty!
                </div>
              )}

              <div>
                <h2 className="mb-3 text-sm font-semibold tracking-wider text-ink-300 uppercase">
                  Live order status
                </h2>
                {activeOrder ? (
                  <OrderTracker
                    key={activeOrder.id}
                    order={activeOrder}
                    onStatusUpdate={handleOrderStatusUpdate}
                  />
                ) : (
                  <p className="text-xs leading-6 text-ink-400">
                    No active order yet. Place an order to watch live SSE status
                    updates.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="dark-scroll mt-5 flex-1 space-y-3 overflow-y-auto">
              {pastOrders.length === 0 ? (
                <p className="text-xs leading-6 text-ink-300">
                  Your past orders will show up here for quick reordering and
                  preference memory.
                </p>
              ) : (
                pastOrders.map((ord, index) => (
                  <div
                    key={ord.id}
                    className={`anim-fade-up rounded-2xl bg-ink-700 p-4 text-xs transition hover:bg-ink-600 ${
                      index > 3 ? "" : `anim-delay-${Math.min(index + 1, 4)}`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-white">
                        {ord.restaurantName ?? "Twiggy Order"}
                      </span>
                      <span className="shrink-0 rounded-full bg-ink-500 px-2 py-0.5 text-[10px] font-semibold">
                        {ord.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="mt-1.5 leading-5 text-ink-200">
                      {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                    </p>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="font-semibold text-white">
                        ₹{ord.total}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrder({
                              toolCount: toolState.toolCount,
                              order: ord,
                            });
                            setSidebarTab("cart");
                          }}
                          className="rounded-lg bg-ink-500 px-2.5 py-1 font-semibold text-white transition hover:bg-ink-400 active:scale-95"
                        >
                          Track
                        </button>
                        <button
                          type="button"
                          disabled={status !== "ready"}
                          onClick={() =>
                            submitPrompt(
                              `Order my usual again from ${ord.restaurantName ?? "that restaurant"}: ${ord.items.map((i) => `${i.quantity} ${i.name}`).join(", ")}`,
                            )
                          }
                          className="rounded-lg bg-flame-600 px-2.5 py-1 font-semibold text-white transition hover:bg-flame-700 active:scale-95 disabled:opacity-50"
                        >
                          Reorder
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="mt-6 rounded-2xl border border-ink-600 bg-ink-700/60 p-4">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold tracking-wider text-ink-300 uppercase">
                MCP Tool Trace
              </p>
              <Radio className="h-4 w-4 text-ink-300" />
            </div>
            <p className="font-display mt-1 text-2xl font-bold">
              {toolState.toolCount}
            </p>
            <p className="text-xs text-ink-400">
              Authenticated calls in this chat
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
