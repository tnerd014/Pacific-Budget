import React, { memo, useLayoutEffect, useEffect, useRef, useState } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export interface AutoFitTextProps {
  text: string | number;
  className?: string;
  maxFontSize?: number;
  minFontSize?: number;
  align?: "left" | "center" | "right";
  as?: "h1" | "h2" | "h3" | "h4" | "p" | "span" | "div";
  style?: React.CSSProperties;
}

export const AutoFitText = memo(function AutoFitText({
  text,
  className = "",
  maxFontSize = 36,
  minFontSize = 11,
  align = "left",
  as: Component = "div",
  style = {},
}: AutoFitTextProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const sizesRef = useRef({ maxFontSize, minFontSize });
  sizesRef.current = { maxFontSize, minFontSize };

  const [fittedStyle, setFittedStyle] = useState<{ fontSize: number; scale: number }>({
    fontSize: maxFontSize,
    scale: 1,
  });

  const stringVal = String(text ?? "");

  const recalculate = () => {
    const container = containerRef.current;
    const measureEl = measureRef.current;
    if (!container || !measureEl) return;

    const containerWidth = container.clientWidth;
    if (containerWidth <= 0) return;

    const naturalWidth = measureEl.getBoundingClientRect().width || measureEl.scrollWidth;
    if (naturalWidth <= 0) return;

    const { maxFontSize: maxFs, minFontSize: minFs } = sizesRef.current;
    const availableWidth = containerWidth * 0.98;

    let nextFontSize = maxFs;
    let nextScale = 1;

    if (naturalWidth > availableWidth) {
      const targetFontSize = Math.floor(maxFs * (availableWidth / naturalWidth));
      if (targetFontSize >= minFs) {
        nextFontSize = targetFontSize;
      } else {
        const minFontWidth = naturalWidth * (minFs / maxFs);
        nextFontSize = minFs;
        nextScale = Math.max(0.4, Math.min(1, minFontWidth > 0 ? availableWidth / minFontWidth : 1));
      }
    }

    setFittedStyle((prev) =>
      prev.fontSize === nextFontSize && Math.abs(prev.scale - nextScale) < 0.005
        ? prev
        : { fontSize: nextFontSize, scale: nextScale }
    );
  };

  useIsomorphicLayoutEffect(() => {
    recalculate();
  }, [stringVal, maxFontSize, minFontSize]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(recalculate);
    });
    ro.observe(container);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const justifyClass =
    align === "center" ? "justify-center" : align === "right" ? "justify-end" : "justify-start";

  const transformOrigin =
    align === "center" ? "center center" : align === "right" ? "right center" : "left center";

  return (
    <Component
      ref={containerRef}
      className={`w-full overflow-hidden min-w-0 flex items-center ${justifyClass}`}
      style={style}
    >
      <span
        ref={measureRef}
        aria-hidden="true"
        className={className}
        style={{
          position: "fixed",
          visibility: "hidden",
          pointerEvents: "none",
          fontSize: `${maxFontSize}px`,
          whiteSpace: "nowrap",
          left: -9999,
          top: -9999,
          lineHeight: 1.1,
        }}
      >
        {stringVal}
      </span>

      <span
        className={`${className} select-none`}
        style={{
          fontSize: `${fittedStyle.fontSize}px`,
          transform: fittedStyle.scale < 1 ? `scale(${fittedStyle.scale})` : "none",
          transformOrigin,
          whiteSpace: "nowrap",
          display: "inline-block",
          lineHeight: 1.15,
        }}
      >
        {stringVal}
      </span>
    </Component>
  );
});
