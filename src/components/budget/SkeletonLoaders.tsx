/**
 * Skeleton loading components for Pacific Budget.
 *
 * Strategy:
 * - Dashboard: Exact-shape skeletons that mirror the real layout (high-visibility first screen).
 * - Other routes: Generic shimmer cards (fast to build, indistinguishable at a glance).
 *
 * All skeletons use the `.skeleton-shimmer` CSS class defined in styles.css
 * which provides an animated moving-gradient shimmer without layout reflows.
 */

/** Single shimmer line — compose these to build any skeleton */
export function SkeletonLine({ h = "h-4", w = "w-full", className = "" }: { h?: string; w?: string; className?: string }) {
  return <div className={`skeleton-shimmer ${h} ${w} ${className}`} />;
}

/** Generic shimmer card — used for list-route loading states */
export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="rounded-xl border border-border/40 p-4 bg-card space-y-3">
      <div className="skeleton-shimmer h-4 w-2/3" />
      {Array.from({ length: lines - 1 }).map((_, i) => (
        <div key={i} className="skeleton-shimmer h-3 w-full" />
      ))}
    </div>
  );
}

// ── Dashboard-specific skeletons ──────────────────────────────────────────────

/** Mirrors the 4 StatCard widgets at the top of the dashboard */
export function StatCardSkeletons() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="rounded-xl border border-border/40 p-4 bg-card space-y-2">
          <div className="skeleton-shimmer h-3 w-16" />
          <div className="skeleton-shimmer h-7 w-24" />
          <div className="skeleton-shimmer h-2 w-12" />
        </div>
      ))}
    </div>
  );
}

/** Mirrors a chart card (bar/line/pie) */
export function ChartCardSkeleton({ height = 200 }: { height?: number }) {
  return (
    <div className="rounded-xl border border-border/40 p-4 bg-card space-y-3">
      <div className="flex items-center justify-between">
        <div className="skeleton-shimmer h-4 w-32" />
        <div className="skeleton-shimmer h-6 w-20 rounded-full" />
      </div>
      <div className="skeleton-shimmer w-full rounded-lg" style={{ height }} />
    </div>
  );
}

/** Mirrors a category breakdown list item */
function BreakdownRowSkeleton() {
  return (
    <div className="flex items-center justify-between py-2">
      <div className="flex items-center gap-2">
        <div className="skeleton-shimmer h-3 w-3 rounded-full" />
        <div className="skeleton-shimmer h-3 w-24" />
      </div>
      <div className="skeleton-shimmer h-3 w-16" />
    </div>
  );
}

/** Full dashboard skeleton — shown on first load until worker replies */
export function DashboardSkeleton() {
  return (
    <div className="space-y-4 pb-20">
      {/* Stat cards row */}
      <StatCardSkeletons />

      {/* Charts row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ChartCardSkeleton height={180} />
        <ChartCardSkeleton height={180} />
      </div>

      {/* Category breakdown */}
      <div className="rounded-xl border border-border/40 p-4 bg-card">
        <div className="skeleton-shimmer h-4 w-40 mb-4" />
        <div className="divide-y divide-border/40">
          {[1, 2, 3, 4, 5].map((i) => (
            <BreakdownRowSkeleton key={i} />
          ))}
        </div>
      </div>

      {/* Cashflow chart */}
      <ChartCardSkeleton height={160} />
    </div>
  );
}

/** Generic list-page skeleton — used for income, expenses, advances, etc. */
export function ListPageSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-2 pb-20">
      {/* Stat cards */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-border/40 p-3 bg-card space-y-2">
            <div className="skeleton-shimmer h-3 w-12" />
            <div className="skeleton-shimmer h-6 w-20" />
          </div>
        ))}
      </div>
      {/* Table rows */}
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg border border-border/40 p-3 bg-card">
          <div className="skeleton-shimmer h-8 w-8 rounded-full shrink-0" />
          <div className="flex-1 space-y-1.5">
            <div className="skeleton-shimmer h-3 w-40" />
            <div className="skeleton-shimmer h-2 w-24" />
          </div>
          <div className="skeleton-shimmer h-4 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}
