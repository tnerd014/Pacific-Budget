import React, { useState } from "react";
import { AutoFitText } from "./AutoFitText";

export interface StatCardProps {
  label: string;
  value: string;
  fullValue?: string;
  valueColor?: string; // Supports Tailwind classes (e.g. "text-emerald-600") or CSS colors (e.g. "#10b981")
  sub?: string;
  trend?: string;
  trendColor?: string;
  trendUp?: boolean;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

// ── Responsive Auto-Fitting Stat Card with Tap-To-View-Full ─────────────
export function StatCard({
  label,
  value,
  fullValue,
  valueColor = "text-foreground",
  sub,
  trend,
  trendColor,
  trendUp,
  icon,
  action,
}: StatCardProps) {
  const [expanded, setExpanded] = useState(false);
  const displayValue = expanded && fullValue ? fullValue : value;
  const canExpand = Boolean(fullValue && fullValue !== value);

  const isUp = trendUp ?? true;
  const tColor = trendColor ?? (isUp ? "text-emerald-500" : "text-red-500");
  const isTailwindClass = valueColor.startsWith("text-");

  return (
    <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border text-left transition-all w-full min-w-0 bg-card hover:bg-accent/20 border-border/80 shadow-xs flex flex-col justify-between select-none">
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-1 mb-1 sm:mb-1.5">
          <span className="text-[9px] sm:text-xs font-bold tracking-wider uppercase text-muted-foreground truncate">
            {label}
          </span>
          {icon && <span className="shrink-0 opacity-70 scale-90 sm:scale-100">{icon}</span>}
        </div>

        <button
          type="button"
          onClick={() => {
            if (canExpand) setExpanded((v) => !v);
          }}
          className={`text-left w-full ${canExpand ? "cursor-pointer group" : "cursor-default"} select-none`}
          title={canExpand ? (expanded ? "Tap to collapse" : `Tap to view: ${fullValue}`) : undefined}
        >
          <AutoFitText
            text={displayValue}
            className={`font-extrabold tracking-tight transition-colors ${isTailwindClass ? valueColor : ""}`}
            style={isTailwindClass ? undefined : { color: valueColor }}
            maxFontSize={22}
            minFontSize={10}
          />

          {(sub || trend || canExpand) && (
            <div className="mt-1 flex items-center justify-between gap-1 min-w-0">
              {trend ? (
                <div className={`flex items-center gap-1 text-[8px] sm:text-xs font-medium ${tColor} truncate`}>
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="shrink-0 sm:w-3 sm:h-3"
                  >
                    {isUp ? (
                      <>
                        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                        <polyline points="16 7 22 7 22 13" />
                      </>
                    ) : (
                      <>
                        <polyline points="22 17 13.5 8.5 8.5 13.5 2 7" />
                        <polyline points="16 17 22 17 22 11" />
                      </>
                    )}
                  </svg>
                  <span className="truncate">{trend}</span>
                </div>
              ) : sub ? (
                <div className="text-[9px] sm:text-[10px] text-muted-foreground opacity-80 truncate">
                  {expanded && canExpand ? "tap to collapse" : sub}
                </div>
              ) : canExpand ? (
                <div className="text-[8px] sm:text-[9px] text-muted-foreground/60 opacity-0 group-hover:opacity-100 transition-opacity truncate">
                  {expanded ? "tap to collapse" : "tap for full"}
                </div>
              ) : null}
            </div>
          )}
        </button>
      </div>

      {action && <div className="mt-2 pt-1.5 sm:mt-3 sm:pt-2 border-t border-border/50">{action}</div>}
    </div>
  );
}
