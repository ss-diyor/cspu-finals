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
  surfaceClass = 'bg-[#FFFFFF]',
}) => {
  const { t } = useI18n();

  if (poolMax <= 1) return null;

  const safeStart = Math.max(1, Math.min(poolMax, Math.round(rangeStart || 1)));
  const safeEnd = Math.max(safeStart, Math.min(poolMax, Math.round(rangeEnd || poolMax)));
  const activePool = safeEnd - safeStart + 1;

  const presetEnds = [30, 50, 90, 100, 120, 150].filter((n) => n < poolMax);
  const isFullRange = safeStart === 1 && safeEnd === poolMax;

  return (
    <div className="space-y-2.5">
      <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
        {t.admin.questionRangeLabel}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2">
          <label className="text-xs text-[#767D8A] font-medium">{t.admin.rangeFrom}</label>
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
            className={`field-input ${surfaceClass} font-mono-tabular w-24 py-2`}
          />
        </div>

        <span className="text-xs text-[#767D8A] font-mono-tabular">—</span>

        <div className="flex items-center gap-2">
          <label className="text-xs text-[#767D8A] font-medium">{t.admin.rangeTo}</label>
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
            className={`field-input ${surfaceClass} font-mono-tabular w-24 py-2`}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {presetEnds.map((endPreset) => {
          const active = safeStart === 1 && safeEnd === endPreset;
          return (
            <button
              key={`r-1-${endPreset}`}
              type="button"
              onClick={() => onChangeRange(1, endPreset)}
              className={`px-2.5 py-1.5 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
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
          className={`px-2.5 py-1.5 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
            isFullRange
              ? 'bg-[#1D3557] text-[#FFFFFF]'
              : `${surfaceClass} text-[#4E5563] hover:bg-[#E7EEF6]`
          }`}
        >
          {t.admin.allQuestionsPreset} (1–{poolMax})
        </button>
      </div>

      <p className="text-xs text-[#767D8A]">
        {t.admin.rangeActiveHint
          .replace('{start}', String(safeStart))
          .replace('{end}', String(safeEnd))
          .replace('{pool}', String(activePool))}
      </p>
    </div>
  );
};
