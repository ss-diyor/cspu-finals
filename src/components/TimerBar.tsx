import React, { useEffect, useRef, useState } from 'react';
import { formatSecondsClock } from '../lib/format';

interface TimerBarProps {
  endsAt: string | null;
  totalSeconds: number;
  serverOffsetMs: number;
  pausedRemainingMs?: number | null;
  isPaused?: boolean;
  label: string;
  onExpire?: () => void;
}

export const TimerBar: React.FC<TimerBarProps> = ({
  endsAt,
  totalSeconds,
  serverOffsetMs,
  pausedRemainingMs,
  isPaused = false,
  label,
  onExpire,
}) => {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (isPaused && pausedRemainingMs != null) return Math.max(0, pausedRemainingMs);
    if (!endsAt) return 0;
    return Math.max(0, Date.parse(endsAt) - (Date.now() + serverOffsetMs));
  });

  const expiredFiredRef = useRef<string | null>(null);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (isPaused) {
      setRemainingMs(Math.max(0, pausedRemainingMs ?? 0));
      return;
    }
    if (!endsAt) {
      setRemainingMs(0);
      return;
    }

    const endMs = Date.parse(endsAt);
    const update = () => {
      const nowServer = Date.now() + serverOffsetMs;
      const rem = Math.max(0, endMs - nowServer);
      setRemainingMs(rem);
      if (rem === 0 && expiredFiredRef.current !== endsAt) {
        expiredFiredRef.current = endsAt;
        // Slight jitter (200-550ms) avoids thundering herd across a classroom
        const jitter = 200 + Math.floor(Math.random() * 350);
        window.setTimeout(() => {
          onExpireRef.current?.();
        }, jitter);
      }
    };

    update();
    const id = window.setInterval(update, 120);
    return () => window.clearInterval(id);
  }, [endsAt, serverOffsetMs, isPaused, pausedRemainingMs]);

  const totalMs = Math.max(1000, totalSeconds * 1000);
  const ratio = Math.max(0, Math.min(1, remainingMs / totalMs));
  const remSec = remainingMs / 1000;

  let barColor = 'var(--accent)';
  let textColor = 'var(--ink-primary)';
  if (isPaused) {
    barColor = 'var(--ink-muted)';
    textColor = 'var(--ink-secondary)';
  } else if (ratio <= 0.15 || remSec <= 5) {
    barColor = 'var(--incorrect)';
    textColor = 'var(--incorrect)';
  } else if (ratio <= 0.35 || remSec <= 10) {
    barColor = 'var(--warning)';
    textColor = 'var(--warning)';
  }

  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <span className="text-xs font-medium uppercase tracking-wider text-[#767D8A]">{label}</span>
        <span
          className="font-mono-tabular text-lg sm:text-xl font-semibold"
          style={{ color: textColor }}
        >
          {formatSecondsClock(remSec)}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-[#EFEDE6] overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-150 ease-linear"
          style={{ width: `${(ratio * 100).toFixed(2)}%`, backgroundColor: barColor }}
        />
      </div>
    </div>
  );
};
