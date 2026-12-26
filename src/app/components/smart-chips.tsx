"use client";

import type { LucideIcon } from "lucide-react";

export type SmartChip = {
  label: string;
  icon?: LucideIcon;
  primary?: boolean;
  onSelect: () => void;
};

export default function SmartChips({
  chips,
  disabled,
}: {
  chips: SmartChip[];
  disabled?: boolean;
}) {
  if (chips.length === 0) return null;
  return (
    <div
      role="toolbar"
      aria-label="Suggested replies"
      className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-3"
    >
      {chips.map((chip, index) => {
        const Icon = chip.icon;
        return (
          <button
            key={chip.label}
            type="button"
            disabled={disabled}
            onClick={chip.onSelect}
            style={{ animationDelay: `${index * 40}ms` }}
            className={`flex shrink-0 animate-rise items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
              chip.primary
                ? "border-primary bg-primary text-primary-foreground hover:bg-[#ad3e27]"
                : "border-border bg-card text-foreground hover:border-primary hover:text-primary"
            }`}
          >
            {Icon && <Icon className="size-3.5" aria-hidden />}
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
