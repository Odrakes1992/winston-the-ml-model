"use client";

import type { CategoryLabels, MLSuggestion } from "@/lib/categories";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CategoryGridProps {
  categoryKeys: string[];
  labels: CategoryLabels;
  currentLabel: string | null;
  mlSuggestion: MLSuggestion | null;
  disabled: boolean;
  onSelect: (key: string) => void;
}

export function CategoryGrid({
  categoryKeys,
  labels,
  currentLabel,
  mlSuggestion,
  disabled,
  onSelect,
}: CategoryGridProps) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {categoryKeys.map((key, idx) => {
        const isSelected = currentLabel === key;
        const isSuggested = !currentLabel && mlSuggestion?.category === key;
        const shortcut = idx < 9 ? String(idx + 1) : idx === 9 ? "0" : "";

        return (
          <Button
            key={key}
            type="button"
            variant={isSelected ? "default" : "outline"}
            disabled={disabled}
            onClick={() => onSelect(key)}
            className={cn(
              "h-auto min-h-14 justify-start gap-2 whitespace-normal py-2 text-left",
              isSuggested && "border-foreground ring-1 ring-foreground"
            )}
          >
            {shortcut && (
              <kbd className="flex size-5 shrink-0 items-center justify-center rounded border bg-muted font-mono text-[10px] text-muted-foreground">
                {shortcut}
              </kbd>
            )}
            <span className="text-sm leading-tight">{labels[key]}</span>
          </Button>
        );
      })}
    </div>
  );
}
