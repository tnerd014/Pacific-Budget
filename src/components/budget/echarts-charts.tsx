/**
 * Tree-shaken ECharts wrapper (echarts/core) — cuts vendor-echarts by ~80%
 * Imports ONLY BarChart, PieChart, LineChart, Grid, Tooltip, Legend, CanvasRenderer.
 */
import { memo, useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, PieChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { formatMoney, useBudget } from "@/lib/budget-store";

echarts.use([BarChart, PieChart, LineChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);

const compact = (v: number) =>
  Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(v);

function useIsDarkMode(): boolean {
  const theme = useBudget((s) => s.theme);
  if (theme === "dark") return true;
  if (theme === "light") return false;
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function LiteEChart({
  option,
  className = "w-full h-full",
}: {
  option: Record<string, any>;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    instanceRef.current = chart;

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        chart.resize();
      });
    });
    ro.observe(el);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    instanceRef.current?.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  return <div ref={containerRef} className={`echarts-for-react ${className}`} />;
}

// ─── ECharts Bar Chart ──────────────────────────────────────────────────────
export const EBarChart = memo(function EBarChart({
  data,
  xAxisKey,
  series,
  currency,
}: {
  data: any[];
  xAxisKey: string;
  series: { key: string; name: string; color: string | string[] }[];
  currency: string;
}) {
  const isDark = useIsDarkMode();

  const option = useMemo(() => {
    const textColor = isDark ? "#94a3b8" : "#64748b";
    const borderColor = isDark ? "#334155" : "#e2e8f0";
    const splitLineColor = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.08)";
    const tooltipBg = isDark ? "#0f172a" : "#ffffff";
    const tooltipText = isDark ? "#f8fafc" : "#0f172a";

    return {
      animationDuration: 280,
      grid: { top: series.length > 1 ? 28 : 12, right: 12, bottom: 12, left: 12, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: tooltipBg,
        borderColor,
        borderWidth: 1,
        textStyle: { color: tooltipText, fontSize: 12 },
        formatter: (params: any) => {
          if (!Array.isArray(params) || params.length === 0) return "";
          const label = params[0].axisValueLabel || params[0].name;
          const lines = params.map(
            (p: any) =>
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:3px;">
                <span style="display:flex;align-items:center;gap:6px;">
                  <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};"></span>
                  <span>${p.seriesName}</span>
                </span>
                <strong style="font-variant-numeric:tabular-nums;">${formatMoney(Number(p.value || 0), currency)}</strong>
              </div>`
          );
          return `<div style="font-weight:600;margin-bottom:4px;">${label}</div>${lines.join("")}`;
        },
      },
      legend:
        series.length > 1
          ? { top: 0, textStyle: { color: textColor, fontSize: 11 }, itemWidth: 10, itemHeight: 10 }
          : undefined,
      xAxis: {
        type: "category",
        data: data.map((d) => d[xAxisKey]),
        axisLine: { lineStyle: { color: borderColor } },
        axisTick: { show: false },
        axisLabel: { color: textColor, fontSize: 11 },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: splitLineColor, type: "dashed" } },
        axisLabel: { color: textColor, fontSize: 11, formatter: (v: number) => `${currency}${compact(v)}` },
      },
      series: series.map((s) => ({
        name: s.name,
        type: "bar",
        barMaxWidth: 28,
        itemStyle: {
          borderRadius: [6, 6, 0, 0],
          color: Array.isArray(s.color)
            ? (p: any) => (s.color as string[])[p.dataIndex % (s.color as string[]).length]
            : s.color,
        },
        data: data.map((d) => Number(d[s.key] || 0)),
      })),
    };
  }, [data, xAxisKey, series, currency, isDark]);

  if (!data || data.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">
        No data available
      </div>
    );
  }

  return <LiteEChart option={option} />;
});

// ─── ECharts Pie / Donut Chart ──────────────────────────────────────────────
export const EPieChart = memo(function EPieChart({
  data,
  colors,
  currency,
}: {
  data: { name: string; value: number; pct?: number }[];
  colors: string[];
  currency: string;
}) {
  const isDark = useIsDarkMode();

  const option = useMemo(() => {
    const borderColor = isDark ? "#334155" : "#e2e8f0";
    const tooltipBg = isDark ? "#0f172a" : "#ffffff";
    const tooltipText = isDark ? "#f8fafc" : "#0f172a";

    return {
      animationDuration: 280,
      color: colors,
      tooltip: {
        trigger: "item",
        backgroundColor: tooltipBg,
        borderColor,
        borderWidth: 1,
        textStyle: { color: tooltipText, fontSize: 12 },
        formatter: (p: any) =>
          `<div style="font-weight:600;">${p.name}</div><div style="margin-top:2px;">${formatMoney(Number(p.value || 0), currency)} (${p.percent}%)</div>`,
      },
      series: [
        {
          type: "pie",
          radius: ["54%", "82%"],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderColor: isDark ? "#0f172a" : "#ffffff", borderWidth: 2 },
          label: { show: false },
          data: data.map((d) => ({ name: d.name, value: d.value })),
        },
      ],
    };
  }, [data, colors, currency, isDark]);

  if (!data || data.length === 0) return null;

  return (
    <div className="h-56 w-56 sm:h-64 sm:w-64 shrink-0">
      <LiteEChart option={option} />
    </div>
  );
});

// ─── ECharts Line Chart ─────────────────────────────────────────────────────
export const ELineChart = memo(function ELineChart({
  data,
  xAxisKey,
  yAxisKey,
  currency,
}: {
  data: any[];
  xAxisKey: string;
  yAxisKey: string;
  currency: string;
}) {
  const isDark = useIsDarkMode();

  const option = useMemo(() => {
    const textColor = isDark ? "#94a3b8" : "#64748b";
    const borderColor = isDark ? "#334155" : "#e2e8f0";
    const splitLineColor = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.08)";
    const tooltipBg = isDark ? "#0f172a" : "#ffffff";
    const tooltipText = isDark ? "#f8fafc" : "#0f172a";

    return {
      animationDuration: 280,
      grid: { top: 16, right: 16, bottom: 12, left: 12, containLabel: true },
      tooltip: {
        trigger: "axis",
        backgroundColor: tooltipBg,
        borderColor,
        borderWidth: 1,
        textStyle: { color: tooltipText, fontSize: 12 },
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          if (!p) return "";
          return `<div style="font-weight:600;">${p.axisValueLabel || p.name}</div><div style="margin-top:2px;">${formatMoney(Number(p.value || 0), currency)}</div>`;
        },
      },
      xAxis: {
        type: "category",
        data: data.map((d) => d[xAxisKey]),
        axisLine: { lineStyle: { color: borderColor } },
        axisTick: { show: false },
        axisLabel: { color: textColor, fontSize: 11 },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: splitLineColor, type: "dashed" } },
        axisLabel: { color: textColor, fontSize: 11, formatter: (v: number) => `${currency}${compact(v)}` },
      },
      series: [
        {
          type: "line",
          smooth: true,
          symbol: "circle",
          symbolSize: 6,
          lineStyle: { width: 3, color: "#10b981" },
          itemStyle: { color: "#10b981" },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(16, 185, 129, 0.28)" },
                { offset: 1, color: "rgba(16, 185, 129, 0.01)" },
              ],
            },
          },
          data: data.map((d) => Number(d[yAxisKey] || 0)),
        },
      ],
    };
  }, [data, xAxisKey, yAxisKey, currency, isDark]);

  if (!data || data.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">
        No data available
      </div>
    );
  }

  return <LiteEChart option={option} />;
});
