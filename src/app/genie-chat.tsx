"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  type UIMessagePart,
  type UIDataTypes,
  type UITools,
} from "ai";
import {
  ArrowUp,
  Cake,
  ChefHat,
  Clock,
  Fish,
  Flame,
  IndianRupee,
  Leaf,
  Mic,
  MicOff,
  Plug,
  ReceiptText,
  Salad,
  ShoppingBag,
  Soup,
  Sparkles,
  Trash2,
  Truck,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getMealPeriodIST } from "@/domain/hinglish";
import { ToolEnvelopeSchema } from "@/domain/schemas";
import AuthModal, { type UserProfile } from "./components/auth-modal";
import DishResults, {
  groupsFromToolData,
  type DishCard,
} from "./components/dish-results";
import RichText from "./components/rich-text";
import SmartChips, { type SmartChip } from "./components/smart-chips";
import ToastStack, { useToasts } from "./components/toast-stack";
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
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const { toasts, push: pushToast, dismiss: dismissToast } = useToasts();
  const inputRef = useRef<HTMLInputElement | null>(null);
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

  function resetDirectPreview() {
    setDirectPreview({
      toolCount: toolState.toolCount,
      mode: "none",
      confirmationId: null,
      total: null,
      etaMinutes: null,
    });
  }

  async function updateManualQuantity(dishId: string, quantity: number) {
    if (!dishId) return;
    setCartBusy(true);
    setBusyDishId(dishId);
    try {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dishId, quantity }),
      });
      const data = (await res.json()) as unknown;
      if (!res.ok) {
        const message =
          isRecord(data) && typeof data.error === "string"
            ? data.error
            : "Couldn't update your cart.";
        throw new Error(message);
      }
      setManualCart({ toolCount: toolState.toolCount, cart: cartFromData(data) });
      resetDirectPreview();
    } catch (err) {
      pushToast({
        tone: "error",
        title: err instanceof Error ? err.message : "Couldn't update your cart.",
      });
    } finally {
      setCartBusy(false);
      setBusyDishId(null);
    }
  }

  async function addDishToCart(dish: DishCard, restaurantName: string) {
    if (!profile) return;
    setBusyDishId(dish.id);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dishId: dish.id, quantity: 1 }),
      });
      const data = (await res.json()) as unknown;
      if (!res.ok) {
        const message =
          isRecord(data) && typeof data.error === "string"
            ? data.error
            : "Couldn't add this dish.";
        throw new Error(message);
      }
      setManualCart({ toolCount: toolState.toolCount, cart: cartFromData(data) });
      resetDirectPreview();
      pushToast({
        tone: "success",
        title: `${dish.name} added from ${restaurantName}`,
        action: { label: "View cart", onClick: () => openCart() },
      });
    } catch (err) {
      pushToast({
        tone: "error",
        title: err instanceof Error ? err.message : "Couldn't add this dish.",
      });
    } finally {
      setBusyDishId(null);
    }
  }

  function openCart() {
    setSidebarTab("cart");
    setCartOpen(true);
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

  // useChat reports "error" after a failed request; the chat must stay usable so the user can retry.
  const chatIdle = status === "ready" || status === "error";

  function submitPrompt(text: string) {
    if (!text.trim() || !chatIdle || !profile) return;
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

  const cravingTiles = [
    { label: "Biryani", icon: Soup, prompt: "Show me the best biryani near me" },
    { label: "South Indian", icon: UtensilsCrossed, prompt: "South Indian breakfast like dosa or idli" },
    { label: "North Indian", icon: ChefHat, prompt: "North Indian meal under ₹350" },
    { label: "Street Food", icon: Flame, prompt: "Spicy street food that arrives fast" },
    { label: "Healthy", icon: Salad, prompt: "Something healthy and light" },
    { label: "Seafood", icon: Fish, prompt: "Top rated seafood dishes" },
    { label: "Chinese", icon: Soup, prompt: "Chinese food, medium spicy" },
    { label: "Desserts", icon: Cake, prompt: "Something sweet for dessert" },
  ];

  const cartQuantities: Record<string, number> = {};
  for (const item of cart?.items ?? []) {
    if (item.dishId) cartQuantities[item.dishId] = item.quantity;
  }
  const cartItemCount = (cart?.items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  const hasCartItems = cartItemCount > 0;
  const orderInFlight =
    !!activeOrder && !["delivered", "cancelled"].includes(String(activeOrder.status));

  const smartChips: SmartChip[] = [];
  if (profile && messages.length > 0 && effectivePreview.mode === "none") {
    if (hasCartItems) {
      smartChips.push({
        label: `Checkout · ₹${cart?.total ?? 0}`,
        icon: ReceiptText,
        primary: true,
        onSelect: () => void handleDirectPreview(),
      });
    }
    if (orderInFlight) {
      smartChips.push({
        label: "Where is my order?",
        icon: Truck,
        onSelect: () => submitPrompt("Where is my latest order right now?"),
      });
    }
    const refinements: [string, typeof Leaf, string][] = [
      ["Cheaper", IndianRupee, "Show me cheaper options"],
      ["Faster", Clock, "Show options that arrive faster"],
      ["Less spicy", Leaf, "Swap for something less spicy"],
      ["More spicy", Flame, "Make it spicier"],
      ["Surprise me", Sparkles, "Surprise me with something highly rated"],
    ];
    for (const [label, icon, prompt] of refinements) {
      smartChips.push({ label, icon, onSelect: () => submitPrompt(prompt) });
    }
    if (hasCartItems) {
      smartChips.push({
        label: "Add a dessert",
        icon: Cake,
        onSelect: () => submitPrompt("Add a dessert from the same restaurant"),
      });
    }
  }

  const chatBusy = status === "submitted" || status === "streaming";

  return (
    <main className="min-h-screen bg-[#faf7f2] text-[#1b2631]">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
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
        <section className="flex min-h-screen flex-col border-r border-[#e2dacf]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2dacf] bg-[#faf7f2]/95 px-6 py-4 backdrop-blur-xs">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#c84b31]">
                Twiggy Genie
              </p>
              <h1 className="mt-0.5 text-xl font-semibold sm:text-2xl">
                Safe AI food ordering over MCP
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile && (
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="rounded-full border border-[#d6cec1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1b2631] transition hover:border-[#c84b31]"
                >
                  <span className="capitalize">{profile.diet}</span> · {profile.city} · ₹{profile.budget}
                  {profile.allergens.length > 0 && (
                    <span className="ml-1.5 text-[#c84b31]">
                      · No {profile.allergens.join(", ")}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowMcpModal(true)}
                className="flex items-center gap-1.5 rounded-full bg-[#e3f4ea] px-3.5 py-1.5 text-xs font-semibold text-[#185237] transition hover:bg-[#d1ecdc]"
              >
                <Plug className="size-3.5" aria-hidden />
                Connect MCP
              </button>
              <button
                type="button"
                onClick={openCart}
                aria-label={`Open cart, ${cartItemCount} items`}
                className="relative flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-ink-foreground transition hover:bg-ink-soft lg:hidden"
              >
                <ShoppingBag className="size-3.5" aria-hidden />
                {hasCartItems ? `₹${cart?.total ?? 0}` : "Cart"}
                {hasCartItems && (
                  <span
                    key={cartItemCount}
                    className="absolute -right-1.5 -top-1.5 flex size-5 animate-pop items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground"
                  >
                    {cartItemCount}
                  </span>
                )}
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-6 sm:px-8">
            {messages.length === 0 && (
              <div className="mx-auto mt-4 max-w-2xl space-y-5">
                <div className="rounded-3xl border border-[#e7dfd3] bg-white p-6 shadow-xs">
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#fef0eb] px-3 py-1 text-xs font-semibold text-[#c84b31]">
                    {mealContext
                      ? `Good ${mealContext.period} · ${mealContext.hourIST}:00 IST`
                      : "Twiggy Genie · Live MCP Agent"}
                  </div>
                  <h2 className="mt-3 text-xl font-semibold">
                    What are you craving today?
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#5c6773]">
                    Genie talks directly to your live{" "}
                    <code className="rounded bg-[#f2ede4] px-1.5 py-0.5 text-xs">
                      /mcp
                    </code>{" "}
                    server. Every dish check, allergen block, diet guardrail,
                    ₹2,000 double-confirm, and single-use confirmation ID is
                    enforced in server code.
                  </p>
                </div>

                <div>
                  <h3 className="mb-2.5 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Tap a craving
                  </h3>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {cravingTiles.map((tile, index) => {
                      const Icon = tile.icon;
                      return (
                        <button
                          key={tile.label}
                          type="button"
                          disabled={!profile}
                          onClick={() => submitPrompt(tile.prompt)}
                          style={{ animationDelay: `${index * 35}ms` }}
                          className="group flex animate-rise flex-col items-center gap-1.5 rounded-2xl border border-border bg-card px-1 py-3 text-[11px] font-semibold text-foreground transition hover:-translate-y-0.5 hover:border-primary active:scale-95 disabled:opacity-50"
                        >
                          <span className="flex size-9 items-center justify-center rounded-full bg-muted text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                            <Icon className="size-4" aria-hidden />
                          </span>
                          <span className="text-center leading-tight">{tile.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="mb-2.5 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Or just ask
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={!profile}
                        onClick={() => submitPrompt(prompt)}
                        className="flex items-start gap-2.5 rounded-2xl border border-[#e2dacf] bg-white px-4 py-3.5 text-left text-sm text-[#1b2631] transition hover:border-[#c84b31] hover:bg-[#fffaf7] disabled:opacity-50"
                      >
                        <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.role === "user"
                    ? "ml-auto max-w-[82%] animate-rise rounded-3xl rounded-br-md bg-[#1b2631] px-5 py-3 text-white shadow-xs"
                    : "flex max-w-full animate-rise flex-col gap-2.5 sm:max-w-[92%]"
                }
              >
                {message.parts.map((part, index) => {
                  if (part.type === "text") {
                    return (
                      <div
                        key={`${message.id}-${index}`}
                        className={`whitespace-pre-wrap text-[15px] leading-7 ${
                          message.role === "assistant"
                            ? "rounded-3xl rounded-bl-md border border-[#e7dfd3] bg-white px-5 py-3.5 shadow-xs"
                            : ""
                        }`}
                      >
                        <RichText text={part.text} />
                      </div>
                    );
                  }
                  if (isToolPart(part)) {
                    const name =
                      part.type === "dynamic-tool"
                        ? getToolName(part.type, part.toolName)
                        : getToolName(part.type);
                    const summary = summarizeToolResult(name, part.output);
                    const envelope =
                      part.state === "output-available"
                        ? ToolEnvelopeSchema.safeParse(part.output)
                        : null;
                    const dishGroups =
                      envelope?.success && envelope.data.ok
                        ? groupsFromToolData(name, envelope.data.data)
                        : [];
                    return (
                      <div key={`${message.id}-${index}`} className="flex flex-col gap-2.5">
                      <details className="rounded-2xl border border-[#e2dacf] bg-white/80 text-xs">
                        <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 font-medium">
                          <span className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                !summary.ok
                                  ? "bg-[#c84b31]"
                                  : part.state === "output-available"
                                    ? "bg-[#1f6e4a]"
                                    : "animate-pulse bg-[#d48b28]"
                              }`}
                            />
                            <code className="font-semibold text-[#1b2631]">
                              {name}
                            </code>
                          </span>
                          <span
                            className={`truncate ${
                              summary.ok ? "text-[#5c6773]" : "text-[#c84b31]"
                            }`}
                          >
                            {summary.label}
                          </span>
                        </summary>
                        <pre className="max-h-72 overflow-auto border-t border-[#ece6dc] bg-[#f7f4ee] p-3 text-[11px] text-[#485665]">
                          {JSON.stringify(
                            { input: part.input, output: part.output },
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                      {dishGroups.length > 0 && (
                        <DishResults
                          groups={dishGroups}
                          cartQuantities={cartQuantities}
                          busyDishId={busyDishId}
                          disabled={!profile || cartBusy || chatBusy}
                          onAdd={(dish, restaurantName) =>
                            void addDishToCart(dish, restaurantName)
                          }
                          onChangeQuantity={(dishId, qty) =>
                            void updateManualQuantity(dishId, qty)
                          }
                        />
                      )}
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            ))}

            {chatBusy ? (
              <div
                role="status"
                className="flex w-fit animate-rise items-center gap-3 rounded-3xl rounded-bl-md border border-border bg-card px-4 py-3 text-xs text-muted-foreground"
              >
                <span className="flex items-center gap-1" aria-hidden>
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      style={{ animationDelay: `${i * 0.15}s` }}
                      className="size-1.5 animate-dot rounded-full bg-primary"
                    />
                  ))}
                </span>
                Genie is checking menus for you
              </div>
            ) : null}

            {chatError && (
              <div className="rounded-2xl border border-[#f2c0b4] bg-[#fdebe6] px-4 py-3 text-sm text-[#96321e]">
                {chatError.message || "Genie encountered an error. Please try again."}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {(chatIdle && effectivePreview.mode !== "none") || actionError ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-[#e2dacf] bg-[#fffaf5] px-6 py-2.5">
              {actionError && (
                <span className="w-full text-xs font-medium text-[#96321e]">
                  {actionError}
                </span>
              )}
              {effectivePreview.mode === "ready" && (
                <>
                  <span className="text-xs font-medium text-[#5c6773]">
                    Preview ready (₹{effectivePreview.total}):
                  </span>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleDirectPlaceOrder()}
                    className="rounded-full bg-[#1f6e4a] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#185237] disabled:opacity-50"
                  >
                    {actionBusy ? "Placing order..." : "Yes, place order"}
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleDirectCancelPreview()}
                    className="rounded-full border border-[#d6cec1] bg-white px-4 py-1.5 text-xs font-semibold text-[#5c6773] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </>
              )}
              {effectivePreview.mode === "high_value" && (
                <>
                  <span className="text-xs font-semibold text-[#96321e]">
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
                    className="rounded-full bg-[#c84b31] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {actionBusy ? "Updating preview..." : "Confirm above ₹2,000"}
                  </button>
                </>
              )}
              {effectivePreview.mode === "budget" && (
                <>
                  <span className="text-xs font-semibold text-[#8a5216]">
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
                    className="rounded-full bg-[#b86e1c] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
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
            className="border-t border-[#e2dacf] bg-[#faf7f2] px-5 pb-4 pt-3 sm:px-6"
          >
            <SmartChips chips={smartChips} disabled={!chatIdle || actionBusy} />
            <div className="flex items-center gap-2 rounded-2xl border border-[#d6cec1] bg-white p-1.5 transition focus-within:border-primary focus-within:shadow-sm">
              <button
                type="button"
                onClick={startVoiceInput}
                title="Voice order (English / Hinglish)"
                aria-label={listening ? "Stop listening" : "Speak your order"}
                aria-pressed={listening}
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition ${
                  listening
                    ? "animate-pulse bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-muted"
                }`}
              >
                {listening ? (
                  <MicOff className="size-5" aria-hidden />
                ) : (
                  <Mic className="size-5" aria-hidden />
                )}
              </button>
              <label htmlFor="genie-input" className="sr-only">
                Message Genie
              </label>
              <input
                id="genie-input"
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    (event.nativeEvent.isComposing || event.keyCode === 229)
                  ) {
                    event.preventDefault();
                  }
                }}
                disabled={!chatIdle || !profile}
                autoComplete="off"
                placeholder={
                  listening
                    ? "Listening… speak your order"
                    : "Try 'kuch teekha under ₹300' or 'make it two'"
                }
                className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-sm outline-none placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={() => setVoiceReply((v) => !v)}
                title="Toggle spoken replies"
                aria-label={voiceReply ? "Turn off spoken replies" : "Turn on spoken replies"}
                aria-pressed={voiceReply}
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition ${
                  voiceReply ? "bg-success-soft text-success" : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {voiceReply ? (
                  <Volume2 className="size-5" aria-hidden />
                ) : (
                  <VolumeX className="size-5" aria-hidden />
                )}
              </button>
              <button
                type="submit"
                disabled={!chatIdle || !profile || !input.trim()}
                aria-label="Send message"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition hover:bg-[#ad3e27] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowUp className="size-5" aria-hidden />
              </button>
            </div>
          </form>
        </section>

        {cartOpen && (
          <button
            type="button"
            aria-label="Close cart"
            onClick={() => setCartOpen(false)}
            className="fixed inset-0 z-30 bg-ink/50 backdrop-blur-[2px] lg:hidden"
          />
        )}
        <aside
          aria-label="Cart and orders"
          className={`fixed inset-y-0 right-0 z-40 flex w-[90%] max-w-sm flex-col overflow-y-auto bg-[#1b2631] p-6 text-white shadow-2xl transition-transform duration-300 lg:static lg:z-auto lg:min-h-screen lg:w-auto lg:max-w-none lg:translate-x-0 lg:shadow-none ${
            cartOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="mb-4 flex items-center justify-between lg:hidden">
            <p className="text-sm font-semibold">Your order</p>
            <button
              type="button"
              onClick={() => setCartOpen(false)}
              aria-label="Close cart"
              className="rounded-lg p-1.5 text-[#9fb3c8] hover:bg-ink-soft hover:text-ink-foreground"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#273645] p-1">
            <button
              type="button"
              onClick={() => setSidebarTab("cart")}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                sidebarTab === "cart"
                  ? "bg-white text-[#1b2631]"
                  : "text-[#bcccdc]"
              }`}
            >
              Live Cart {cart && cart.items.length > 0 ? `(${cart.items.length})` : ""}
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("orders")}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                sidebarTab === "orders"
                  ? "bg-white text-[#1b2631]"
                  : "text-[#bcccdc]"
              }`}
            >
              Orders {pastOrders.length > 0 ? `(${pastOrders.length})` : ""}
            </button>
          </div>

          {sidebarTab === "cart" ? (
            <div className="mt-5 flex-1 space-y-6">
              {cart && cart.items.length > 0 ? (
                <div className="rounded-3xl bg-white p-5 text-[#1b2631]">
                  {cart.restaurantName && (
                    <p className="text-xs font-bold uppercase tracking-wider text-[#c84b31]">
                      {cart.restaurantName}
                    </p>
                  )}
                  <div className="mt-2 divide-y divide-[#eee9e2]">
                    {cart.items.map((item, index) => (
                      <div
                        key={`${item.dishId || item.name}-${index}`}
                        className="flex items-center justify-between gap-2 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {item.name}
                          </p>
                          <p className="text-xs text-[#68727d]">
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
                            className="h-6 w-6 rounded-full bg-[#f0ebe2] text-xs font-bold hover:bg-[#e2dacf] disabled:opacity-40"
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
                            className="h-6 w-6 rounded-full bg-[#f0ebe2] text-xs font-bold hover:bg-[#e2dacf] disabled:opacity-40"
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
                  <div className="flex justify-between border-t border-[#e2dacf] pt-4 text-base font-semibold">
                    <span>Total</span>
                    <span>₹{cart.total}</span>
                  </div>
                  {typeof cart.etaMinutes === "number" && cart.etaMinutes > 0 && (
                    <p className="mt-1 text-xs text-[#5c6773]">
                      Estimated delivery: ~{cart.etaMinutes} min
                    </p>
                  )}
                  {cart.requiresHighValueConfirmation && (
                    <p className="mt-3 rounded-xl bg-[#fdebe6] p-3 text-xs font-medium text-[#96321e]">
                      Above ₹2,000 — requires a second explicit confirmation.
                    </p>
                  )}
                  {cart.profileBudgetExceeded &&
                    !cart.requiresHighValueConfirmation && (
                      <p className="mt-3 rounded-xl bg-[#fff4e5] p-3 text-xs font-medium text-[#8a5216]">
                        Exceeds your profile budget (₹{profile?.budget}).
                      </p>
                    )}
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      disabled={!chatIdle || actionBusy}
                      onClick={() => {
                        setCartOpen(false);
                        void handleDirectPreview();
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#c84b31] py-2.5 text-xs font-semibold text-white transition hover:bg-[#ad3e27] active:scale-[0.98] disabled:opacity-50"
                    >
                      <ReceiptText className="size-4" aria-hidden />
                      {actionBusy ? "Loading..." : "Preview order"}
                    </button>
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={clearManualCart}
                      aria-label="Clear cart"
                      className="flex items-center gap-1 rounded-xl border border-[#d6cec1] px-3 py-2 text-xs font-semibold text-[#5c6773] transition hover:border-primary hover:text-primary"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                      Clear
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-[#3b4f63] p-6 text-center text-sm text-[#9fb3c8]">
                  <ShoppingBag className="size-6" aria-hidden />
                  <p>Your cart is empty.</p>
                  <p className="text-xs leading-relaxed">
                    Ask Genie or tap a craving, then hit <strong className="text-ink-foreground">Add</strong> on any dish card.
                  </p>
                </div>
              )}

              <div>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#9fb3c8]">
                  Live order status
                </h2>
                {activeOrder ? (
                  <OrderTracker
                    key={activeOrder.id}
                    order={activeOrder}
                    onStatusUpdate={handleOrderStatusUpdate}
                  />
                ) : (
                  <p className="text-xs text-[#829ab1]">
                    No active order yet. Place an order to watch live SSE status
                    updates.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-5 flex-1 space-y-3 overflow-y-auto">
              {pastOrders.length === 0 ? (
                <p className="text-xs text-[#829ab1]">
                  Your past orders will show up here for quick reordering and
                  preference memory.
                </p>
              ) : (
                pastOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-2xl bg-[#273645] p-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {ord.restaurantName ?? "Twiggy Order"}
                      </span>
                      <span className="rounded-full bg-[#3b4f63] px-2 py-0.5 text-[10px] font-semibold">
                        {ord.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#bcccdc]">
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
                          className="rounded-lg bg-[#3b4f63] px-2.5 py-1 font-semibold hover:bg-[#4c647d]"
                        >
                          Track
                        </button>
                        <button
                          type="button"
                          disabled={!chatIdle}
                          onClick={() =>
                            submitPrompt(
                              `Order my usual again from ${ord.restaurantName ?? "that restaurant"}: ${ord.items.map((i) => `${i.quantity} ${i.name}`).join(", ")}`,
                            )
                          }
                          className="rounded-lg bg-[#c84b31] px-2.5 py-1 font-semibold text-white disabled:opacity-50"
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

          <div className="mt-6 rounded-2xl border border-[#334659] p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9fb3c8]">
              MCP Tool Trace
            </p>
            <p className="mt-1 text-2xl font-semibold">{toolState.toolCount}</p>
            <p className="text-xs text-[#829ab1]">
              Authenticated calls in this chat
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
