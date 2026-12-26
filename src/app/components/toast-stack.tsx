"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";

export type Toast = {
  id: number;
  tone: "success" | "error";
  title: string;
  action?: { label: string; onClick: () => void };
};

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), toast.tone === "error" ? 5000 : 3000);
    },
    [dismiss],
  );

  return { toasts, push, dismiss };
}

export default function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === "error" ? "alert" : "status"}
          className="pointer-events-auto flex w-full max-w-sm animate-rise items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-ink-foreground shadow-lg"
        >
          {toast.tone === "success" ? (
            <CircleCheck className="size-5 shrink-0 text-[#6fd6a3]" aria-hidden />
          ) : (
            <CircleAlert className="size-5 shrink-0 text-[#f28466]" aria-hidden />
          )}
          <p className="flex-1 leading-snug text-pretty">{toast.title}</p>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.onClick();
                onDismiss(toast.id);
              }}
              className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-[#f28466] hover:bg-ink-soft"
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded-lg p-1 text-[#9fb3c8] hover:bg-ink-soft hover:text-ink-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
