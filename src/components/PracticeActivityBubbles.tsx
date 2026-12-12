import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';

export interface PracticeDailyPoint {
  key: string;
  label: string;
  attempts: number;
  questions: number;
  avgAccuracy: number;
}

type BubbleLayoutMode = 'cluster' | 'timeline';

interface PracticeActivityBubblesProps {
  days: PracticeDailyPoint[];
  maxDailyAttempts: number;
}

interface MeasuredNode extends PracticeDailyPoint {
  idx: number;
  r: number;
  ratio: number;
}

interface PlacedNode extends MeasuredNode {
  x: number;
  y: number;
}

function computeNodes(days: PracticeDailyPoint[], width: number, height: number): MeasuredNode[] {
  const maxVal = Math.max(1, ...days.map((d) => d.attempts));
  const compact = width < 520;
  const minD = compact ? 38 : 44;
  const maxD = compact
    ? Math.min(92, Math.round(height * 0.36))
    : Math.min(118, Math.round(height * 0.44));

  return days.map((d, idx) => {
    if (d.attempts <= 0) {
      return { ...d, idx, r: minD / 2, ratio: 0 };
    }
    const ratio = Math.sqrt(d.attempts / maxVal);
    const diam = minD + 8 + ratio * (maxD - minD - 8);
    return { ...d, idx, r: diam / 2, ratio };
  });
}

// Organic zero-overlap proportional circle packing (Crypto-Bubbles inspired)
function packCluster(nodes: MeasuredNode[], width: number, height: number): PlacedNode[] {
  const pad = 8;
  const gap = 6;
  const cx = width / 2;
  const cy = height / 2;
  const aspectX = Math.max(1.25, width / Math.max(200, height));

  const sorted = [...nodes].sort((a, b) => b.r - a.r || b.idx - a.idx);
  const placed: PlacedNode[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const base = sorted[i];
    if (i === 0) {
      placed.push({
        ...base,
        x: cx - Math.min(30, width * 0.045),
        y: cy,
      });
      continue;
    }

    let bestX = cx;
    let bestY = cy;
    let found = false;

    for (let step = 0; step < 720; step++) {
      const angle = step * 0.42;
      const dist = 4 + step * 0.62;
      const tx = cx + Math.cos(angle) * dist * aspectX;
      const ty = cy + Math.sin(angle) * dist * 0.72;

      if (
        tx - base.r < pad ||
        tx + base.r > width - pad ||
        ty - base.r < pad ||
        ty + base.r > height - pad
      ) {
        continue;
      }

      let collides = false;
      for (const p of placed) {
        const dx = tx - p.x;
        const dy = ty - p.y;
        const minDist = base.r + p.r + gap;
        if (dx * dx + dy * dy < minDist * minDist) {
          collides = true;
          break;
        }
      }

      if (!collides) {
        bestX = tx;
        bestY = ty;
        found = true;
        break;
      }
    }

    if (!found) {
      const spanW = Math.max(10, width - 2 * (pad + base.r));
      const spanH = Math.max(10, height - 2 * (pad + base.r));
      bestX = pad + base.r + ((i * 61) % spanW);
      bestY = pad + base.r + ((i * 43) % spanH);
    }

    placed.push({ ...base, x: bestX, y: bestY });
  }

  // Soft gravity & non-overlapping relaxation for a tight, harmonious constellation
  for (let iter = 0; iter < 38; iter++) {
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i];
      a.x += (cx - a.x) * 0.018;
      a.y += (cy - a.y) * 0.026;

      for (let j = i + 1; j < placed.length; j++) {
        const b = placed[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = a.r + b.r + gap;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.52;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }

      a.x = Math.max(pad + a.r, Math.min(width - pad - a.r, a.x));
      a.y = Math.max(pad + a.r, Math.min(height - pad - a.r, a.y));
    }
  }

  // Re-center bounding box inside the stage
  if (placed.length > 0) {
    const minX = Math.min(...placed.map((p) => p.x - p.r));
    const maxX = Math.max(...placed.map((p) => p.x + p.r));
    const minY = Math.min(...placed.map((p) => p.y - p.r));
    const maxY = Math.max(...placed.map((p) => p.y + p.r));
    const shiftX = cx - (minX + maxX) / 2;
    const shiftY = cy - (minY + maxY) / 2;

    for (const p of placed) {
      p.x = Math.max(pad + p.r, Math.min(width - pad - p.r, p.x + shiftX));
      p.y = Math.max(pad + p.r, Math.min(height - pad - p.r, p.y + shiftY));
    }
  }

  return placed;
}

// Chronological 14-day wave layout (2 clean rows of 7 on mobile/tablet, flowing wave on desktop)
function packTimeline(nodes: MeasuredNode[], width: number, height: number): PlacedNode[] {
  const twoRows = width < 760;
  const padX = twoRows ? 34 : 44;
  const usableW = Math.max(140, width - padX * 2);

  if (twoRows) {
    const maxAllowedR = Math.min(44, Math.max(20, (usableW / 6) * 0.44));
    return nodes.map((n, idx) => {
      const r = Math.min(n.r, maxAllowedR);
      const row = idx < 7 ? 0 : 1;
      const col = idx % 7;
      const x = padX + (col / 6) * usableW;
      const y = row === 0 ? height * 0.29 : height * 0.72;
      return { ...n, r, x, y };
    });
  }

  const maxAllowedR = Math.min(50, Math.max(24, (usableW / 13) * 0.74));
  return nodes.map((n, idx) => {
    const r = Math.min(n.r, maxAllowedR);
    const x = padX + (idx / Math.max(1, nodes.length - 1)) * usableW;
    const y = height * 0.56 - n.ratio * (height * 0.16) + (idx % 2 === 0 ? 12 : -12);
    return { ...n, r, x, y };
  });
}

export const PracticeActivityBubbles: React.FC<PracticeActivityBubblesProps> = ({
  days,
  maxDailyAttempts,
}) => {
  const { t } = useI18n();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 780,
    height: 280,
  });
  const [layoutMode, setLayoutMode] = useState<BubbleLayoutMode>('cluster');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize((prev) =>
          Math.abs(prev.width - rect.width) < 2 && Math.abs(prev.height - rect.height) < 2
            ? prev
            : { width: Math.round(rect.width), height: Math.round(rect.height) }
        );
      }
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const defaultSelectedKey = useMemo(() => {
    if (days.length === 0) return null;
    let best = days[days.length - 1];
    for (const d of days) {
      if (d.attempts > best.attempts || (d.attempts === best.attempts && d.key > best.key)) {
        best = d;
      }
    }
    return best.key;
  }, [days]);

  const effectiveSelectedKey =
    selectedKey && days.some((d) => d.key === selectedKey) ? selectedKey : defaultSelectedKey;

  const selectedDay = useMemo(
    () => days.find((d) => d.key === effectiveSelectedKey) ?? days[days.length - 1] ?? null,
    [days, effectiveSelectedKey]
  );

  const placedNodes = useMemo(() => {
    const measured = computeNodes(days, stageSize.width, stageSize.height);
    return layoutMode === 'cluster'
      ? packCluster(measured, stageSize.width, stageSize.height)
      : packTimeline(measured, stageSize.width, stageSize.height);
  }, [days, stageSize.width, stageSize.height, layoutMode]);

  return (
    <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
      {/* Header: Title, Selected Telemetry & Cluster/Timeline Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.practiceStats.dailyChartTitle}
          </h2>
          {selectedDay ? (
            <p className="text-xs text-[#4E5563] leading-relaxed">
              {selectedDay.attempts > 0
                ? t.practiceStats.bubbleDaySummary
                    .replace('{date}', selectedDay.label)
                    .replace('{runs}', String(selectedDay.attempts))
                    .replace('{questions}', String(selectedDay.questions))
                    .replace('{accuracy}', String(selectedDay.avgAccuracy))
                : t.practiceStats.bubbleDayEmpty.replace('{date}', selectedDay.label)}
            </p>
          ) : (
            <p className="text-xs text-[#4E5563]">{t.practiceStats.dailyChartLead}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <LiquidSegmentedControl<BubbleLayoutMode>
            variant="accent"
            ariaLabel={t.practiceStats.dailyChartTitle}
            value={layoutMode}
            onChange={setLayoutMode}
            className="inline-flex items-center gap-1"
            itemClassName="px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
            options={[
              { value: 'cluster', label: t.practiceStats.bubbleModeCluster },
              { value: 'timeline', label: t.practiceStats.bubbleModeTimeline },
            ]}
          />
          <span className="font-mono-tabular text-xs px-3 py-1.5 rounded-full bg-[#E7EEF6] text-[#1D3557] font-semibold">
            {t.practiceStats.dailyPeakLabel.replace('{count}', String(maxDailyAttempts))}
          </span>
        </div>
      </div>

      {/* Liquid Glass Bubble Constellation Stage */}
      <div
        ref={stageRef}
        className="lg-activity-stage w-full rounded-2xl h-[268px] sm:h-[296px]"
      >
        <div className="lg-activity-orb -top-14 -left-12 w-56 h-56 opacity-20" />
        <div className="lg-activity-orb -bottom-16 -right-12 w-60 h-60 opacity-15" />

        {placedNodes.map((node) => {
          const diam = Math.round(node.r * 2);
          const isActive = node.attempts > 0;
          const isBig = diam >= 82;
          const isMed = diam >= 58;
          const isSelected = node.key === effectiveSelectedKey;
          const corePct = `${Math.round(54 + node.ratio * 34)}%`;
          const edgePct = `${Math.round(76 + node.ratio * 20)}%`;
          const glowPct = `${Math.round(18 + node.ratio * 22)}%`;
          const floatDur = `${(3.8 + (node.idx % 5) * 0.45).toFixed(2)}s`;
          const floatDelay = `${((node.idx % 7) * -0.55).toFixed(2)}s`;

          return (
            <button
              key={node.key}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedKey(node.key)}
              onMouseEnter={() => setSelectedKey(node.key)}
              onFocus={() => setSelectedKey(node.key)}
              title={`${node.label}: ${node.attempts} / ${node.questions}`}
              className={`lg-activity-bubble ${
                isActive ? 'lg-activity-bubble-active' : 'lg-activity-bubble-dormant'
              } ${isSelected ? 'is-selected' : ''}`}
              style={
                {
                  left: `${node.x.toFixed(1)}px`,
                  top: `${node.y.toFixed(1)}px`,
                  width: `${diam}px`,
                  height: `${diam}px`,
                  zIndex: isActive ? 10 + Math.round(node.ratio * 10) : 2,
                  '--lg-core-pct': corePct,
                  '--lg-edge-pct': edgePct,
                  '--lg-glow-pct': glowPct,
                  '--lg-float-dur': floatDur,
                  '--lg-float-delay': floatDelay,
                } as React.CSSProperties
              }
            >
              {isActive ? (
                <>
                  <span
                    className="font-mono-tabular font-bold leading-none"
                    style={{ fontSize: isBig ? '20px' : isMed ? '15px' : '13px' }}
                  >
                    {node.attempts}
                  </span>
                  <span
                    className="font-mono-tabular opacity-90 leading-tight mt-0.5"
                    style={{ fontSize: isBig ? '11px' : '10px' }}
                  >
                    {node.label}
                  </span>
                  {isBig && (
                    <span className="font-mono-tabular opacity-80 leading-none mt-0.5 text-[10px]">
                      {node.avgAccuracy}%
                    </span>
                  )}
                </>
              ) : (
                <span className="font-mono-tabular font-medium leading-none text-[10px]">
                  {node.label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
