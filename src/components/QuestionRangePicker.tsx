import React from 'react';
import { useI18n } from '../i18n';

interface QuestionRangePickerProps {
  poolMax: number;
  rangeStart: number;
  rangeEnd: number;
  onChangeRange: (start: number, end: number) => void;
  surfaceClass?: string;
}

export const QuestionRangePicker: React.FC<QuestionRangePickerProps> = ({
  poolMax,
  rangeStart,
  rangeEnd,
  onChangeRange,
  surfaceClass = 'bg-[#EFEDE6]',
}) => {
  const { t } = useI18n();

  if (poolMax <= 1) return null;

  const safeStart = Math.max(1, Math.min(poolMax, Math.round(rangeStart || 1)));
  const safeEnd = Math.max(safeStart, Math.min(poolMax, Math.round(rangeEnd || poolMax)));
  const activePool = safeEnd - safeStart + 1;

  const pctStart = ((safeStart - 1) / (poolMax - 1)) * 100;
  const pctEnd = ((safeEnd - 1) / (poolMax - 1)) * 100;

  const presetEnds = [30, 50, 90, 100, 120, 150].filter((n) => n < poolMax);
  const isFullRange = safeStart === 1 && safeEnd === poolMax;
  const startThumbOnTop = safeStart > poolMax - Math.max(3, Math.round(poolMax * 0.08));

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
          {t.admin.questionRangeLabel}
        </span>
        <span className="px-2.5 py-0.5 rounded-full text-xs font-mono-tabular font-semibold bg-[#E7EEF6] text-[#1D3557]">
          #{safeStart}–{safeEnd} · {activePool}
        </span>
      </div>

      {/* Visual Dual-Handle Range Bar */}
      <div className="practice-dual-range-wrap px-0.5">
        <div className="practice-dual-range-track" />
        <div
          className="practice-dual-range-fill"
          style={{
            left: `${pctStart}%`,
            width: `${Math.max(1.5, pctEnd - pctStart)}%`,
          }}
        />
        <input
          type="range"
          min={1}
          max={poolMax}
          value={safeStart}
          aria-label={t.admin.rangeFrom}
          style={{ zIndex: startThumbOnTop ? 4 : 2 }}
          onChange={(e) => {
            const nextStart = Math.min(Number(e.target.value), safeEnd);
            onChangeRange(Math.max(1, nextStart), safeEnd);
          }}
          className="practice-dual-range-input"
        />
        <input
          type="range"
          min={1}
          max={poolMax}
          value={safeEnd}
          aria-label={t.admin.rangeTo}
          style={{ zIndex: 3 }}
          onChange={(e) => {
            const nextEnd = Math.max(Number(e.target.value), safeStart);
            onChangeRange(safeStart, Math.min(poolMax, nextEnd));
          }}
          className="practice-dual-range-input"
        />
      </div>

      {/* Compact Native Pill Inputs */}
      <div className="flex items-center gap-2.5">
        <label
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl flex-1 ${surfaceClass} transition-colors focus-within:ring-2 focus-within:ring-[var(--accent)]`}
        >
          <span className="text-xs font-medium text-[#767D8A]">{t.admin.rangeFrom}</span>
          <input
            type="number"
            min={1}
            max={poolMax}
            value={safeStart}
            onChange={(e) => {
              const raw = Number(e.target.value);
              const nextStart = Number.isFinite(raw)
                ? Math.max(1, Math.min(poolMax, Math.round(raw)))
                : 1;
              onChangeRange(nextStart, Math.max(nextStart, safeEnd));
            }}
            className="no-spinner w-16 bg-transparent text-right font-mono-tabular text-sm font-semibold text-[#181A1F] focus-visible:!shadow-none"
          />
        </label>

        <span className="text-xs text-[#767D8A] font-mono-tabular select-none">—</span>

        <label
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl flex-1 ${surfaceClass} transition-colors focus-within:ring-2 focus-within:ring-[var(--accent)]`}
        >
          <span className="text-xs font-medium text-[#767D8A]">{t.admin.rangeTo}</span>
          <input
            type="number"
            min={safeStart}
            max={poolMax}
            value={safeEnd}
            onChange={(e) => {
              const raw = Number(e.target.value);
              const nextEnd = Number.isFinite(raw)
                ? Math.max(safeStart, Math.min(poolMax, Math.round(raw)))
                : poolMax;
              onChangeRange(safeStart, nextEnd);
            }}
            className="no-spinner w-16 bg-transparent text-right font-mono-tabular text-sm font-semibold text-[#181A1F] focus-visible:!shadow-none"
          />
        </label>
      </div>

      {/* Single-Row Horizontally Scrollable Range Presets */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {presetEnds.map((endPreset) => {
          const active = safeStart === 1 && safeEnd === endPreset;
          return (
            <button
              key={`r-1-${endPreset}`}
              type="button"
              onClick={() => onChangeRange(1, endPreset)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                active
                  ? 'bg-[#1D3557] text-[#FFFFFF]'
                  : `${surfaceClass} text-[#4E5563] hover:bg-[#E7EEF6]`
              }`}
            >
              1–{endPreset}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChangeRange(1, poolMax)}
          className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
            isFullRange
              ? 'bg-[#1D3557] text-[#FFFFFF]'
              : `${surfaceClass} text-[#4E5563] hover:bg-[#E7EEF6]`
          }`}
        >
          {t.admin.allQuestionsPreset} (1–{poolMax})
        </button>
      </div>
    </div>
  );
};
