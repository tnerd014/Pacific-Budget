/**
 * EmptyState — illustrated empty state component.
 *
 * Replaces plain "No data" text with:
 * - A themed icon in a soft circular container
 * - A clear title and optional description
 * - An optional CTA button
 *
 * Usage:
 *   <EmptyState
 *     icon={Receipt}
 *     title="No transactions yet"
 *     description="Add your first income or expense to get started."
 *     action={{ label: "Add Transaction", onClick: () => setTxOpen(true) }}
 *   />
 */

import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, secondaryAction, className = "" }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center py-16 px-6 text-center ${className}`}>
      {/* Icon container — soft background ring, primary-tinted icon */}
      <div className="relative mb-5">
        <div className="w-20 h-20 rounded-full bg-primary/8 flex items-center justify-center">
          <div className="w-14 h-14 rounded-full bg-primary/12 flex items-center justify-center">
            <Icon className="w-7 h-7 text-primary/70" strokeWidth={1.5} />
          </div>
        </div>
        {/* Subtle decorative dots */}
        <div className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-primary/20" />
        <div className="absolute -bottom-0.5 -left-1.5 w-2 h-2 rounded-full bg-primary/15" />
      </div>

      <h3 className="text-base font-semibold text-foreground mb-1.5">{title}</h3>

      {description && (
        <p className="text-sm text-muted-foreground max-w-xs leading-relaxed mb-6">
          {description}
        </p>
      )}

      {!description && action && <div className="mb-6" />}

      {/* Action buttons */}
      {(action || secondaryAction) && (
        <div className="flex flex-col sm:flex-row gap-2 w-full max-w-xs">
          {action && (
            <Button
              onClick={action.onClick}
              className="flex-1 card-tap"
              size="sm"
            >
              {action.label}
            </Button>
          )}
          {secondaryAction && (
            <Button
              onClick={secondaryAction.onClick}
              variant="outline"
              className="flex-1 card-tap"
              size="sm"
            >
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
