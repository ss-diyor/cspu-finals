import { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface LiquidSegmentItem<T extends string> {
  value: T;
  label: string;
}

interface LiquidSegmentedControlProps<T extends string> {
  options: Array<LiquidSegmentItem<T>>;
  value: T;
  onChange: (next: T) => void;
  variant?: 'surface' | 'accent';
  className?: string;
  itemClassName?: string;
  ariaLabel?: string;
}

export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  variant = 'surface',
  className = 'inline-flex items-center gap-1',
  itemClassName = 'px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap',
  ariaLabel,
}: LiquidSegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [rect, setRect] = useState({ left: 0, width: 0, visible: false });
  const [sheenX, setSheenX] = useState<number | null>(null);

  const measure = useCallback(() => {
    const btn = btnRefs.current[value];
    if (!btn || btn.offsetWidth <= 0) return;
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    setRect((prev) =>
      prev.left === left && prev.width === width && prev.visible
        ? prev
        : { left, width, visible: true }
    );
  }, [value]);

  const sig = options.map((o) => o.label).join('|');

  useLayoutEffect(() => {
    measure();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, sig]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      onPointerMove={(e) => {
        const bounds = e.currentTarget.getBoundingClientRect();
        setSheenX(e.clientX - bounds.left);
      }}
      onPointerLeave={() => setSheenX(null)}
      className={`lg-dock p-1 ${className}`}
    >
      <span
        aria-hidden="true"
        className="lg-sheen"
        style={{
          left: sheenX === null ? '50%' : `${sheenX}px`,
          opacity: sheenX === null ? 0 : 1,
        }}
      />
      <span
        aria-hidden="true"
        className={variant === 'accent' ? 'lg-lens-accent' : 'lg-lens'}
        style={{
          transform: `translate3d(${rect.left}px, 0, 0)`,
          width: `${rect.width}px`,
          opacity: rect.visible ? 1 : 0,
        }}
      />
      {options.map((opt) => {
        const active = opt.value === value;
        const textTone =
          variant === 'accent'
            ? active
              ? 'text-[#FFFFFF]'
              : 'text-[#4E5563] hover:text-[#181A1F]'
            : active
              ? 'text-[#181A1F]'
              : 'text-[#4E5563] hover:text-[#181A1F]';
        return (
          <button
            key={opt.value}
            ref={(node) => {
              btnRefs.current[opt.value] = node;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`lg-item bg-transparent cursor-pointer text-center ${itemClassName} ${textTone}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
