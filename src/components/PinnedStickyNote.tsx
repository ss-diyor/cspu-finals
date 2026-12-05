import type { CSSProperties } from 'react';
import type { CalendarReminder, ReminderColor } from '../types/quiz';

export interface StickyPalette {
  paper: string;
  curlShade: string;
  curlLight: string;
  ink: string;
  muted: string;
  pillBg: string;
  swatch: string;
  pinMain: string;
  pinDark: string;
  pinDeep: string;
  pinRim: string;
  pinSheen: string;
}

export const REMINDER_COLORS: ReminderColor[] = ['yellow', 'mint', 'sky', 'rose'];

export const STICKY_PALETTES: Record<ReminderColor, StickyPalette> = {
  yellow: {
    paper: '#FCE055',
    curlShade: '#E2BE28',
    curlLight: '#FFF2A8',
    ink: '#2A2104',
    muted: '#6E5A10',
    pillBg: 'rgba(42, 33, 4, 0.09)',
    swatch: '#F7D23B',
    pinMain: '#D83123',
    pinDark: '#A11D14',
    pinDeep: '#76120B',
    pinRim: '#F04D3E',
    pinSheen: '#FFA296',
  },
  mint: {
    paper: '#B9F0D2',
    curlShade: '#82D4A8',
    curlLight: '#DDFCEB',
    ink: '#0D3824',
    muted: '#296B4B',
    pillBg: 'rgba(13, 56, 36, 0.09)',
    swatch: '#8EE3B5',
    pinMain: '#1D3557',
    pinDark: '#13243D',
    pinDeep: '#0A1628',
    pinRim: '#325482',
    pinSheen: '#93B6E3',
  },
  sky: {
    paper: '#C8E2FF',
    curlShade: '#90BEF2',
    curlLight: '#E6F2FF',
    ink: '#102847',
    muted: '#315785',
    pillBg: 'rgba(16, 40, 71, 0.09)',
    swatch: '#9ECBFF',
    pinMain: '#D83123',
    pinDark: '#A11D14',
    pinDeep: '#76120B',
    pinRim: '#F04D3E',
    pinSheen: '#FFA296',
  },
  rose: {
    paper: '#FFD2DD',
    curlShade: '#EAA0B3',
    curlLight: '#FFE9EF',
    ink: '#4A1424',
    muted: '#85324B',
    pillBg: 'rgba(74, 20, 36, 0.09)',
    swatch: '#FFB3C6',
    pinMain: '#1D3557',
    pinDark: '#13243D',
    pinDeep: '#0A1628',
    pinRim: '#325482',
    pinSheen: '#93B6E3',
  },
};

function computeTiltDeg(seed: string): number {
  const presets = [-1.15, 0.85, -0.55, 1.05, -0.8, 0.5];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return presets[Math.abs(hash) % presets.length];
}

interface PinnedStickyNoteProps {
  reminder: CalendarReminder;
  compact?: boolean;
  previewOnly?: boolean;
  labels: {
    doneLabel: string;
    markDone: string;
    reopen: string;
    deleteLabel: string;
    colorNames: Record<ReminderColor, string>;
  };
  onToggleDone?: (reminder: CalendarReminder) => void;
  onChangeColor?: (reminder: CalendarReminder, color: ReminderColor) => void;
  onDelete?: (reminder: CalendarReminder) => void;
  onSelectDate?: (dateKey: string) => void;
}

export function PinnedStickyNote({
  reminder,
  compact = false,
  previewOnly = false,
  labels,
  onToggleDone,
  onChangeColor,
  onDelete,
  onSelectDate,
}: PinnedStickyNoteProps) {
  const palette = STICKY_PALETTES[reminder.color] ?? STICKY_PALETTES.yellow;
  const tilt = previewOnly ? -0.9 : computeTiltDeg(reminder.id);

  const noteStyle: CSSProperties & { '--sticky-rot': string } = {
    backgroundColor: palette.paper,
    color: palette.ink,
    '--sticky-rot': `${tilt}deg`,
  };

  return (
    <article
      className={`sticky-note relative select-none ${
        compact ? 'pt-7 px-4 pb-3.5' : 'pt-8 px-5 pb-4'
      } ${reminder.is_done ? 'sticky-note-done' : ''}`}
      style={noteStyle}
    >
      {/* Sculpted 2.5D Angled Pushpin pierced into the top center (pure flat layered SVG, zero gradients) */}
      <div
        className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 z-10"
        aria-hidden="true"
      >
        <svg
          width="54"
          height="52"
          viewBox="0 0 54 52"
          fill="none"
          className="sticky-pin-svg overflow-visible"
        >
          {/* Soft contact shadow cast onto sticky-note paper */}
          <ellipse cx="29.5" cy="41.5" rx="11.5" ry="4.6" fill="rgba(28, 22, 6, 0.17)" />
          <ellipse cx="25.2" cy="40.2" rx="4.2" ry="2.2" fill="rgba(28, 22, 6, 0.24)" />

          {/* Tiny dark pinhole where metallic needle enters paper */}
          <ellipse cx="22.8" cy="40.5" rx="2.1" ry="1.35" fill="rgba(24, 18, 4, 0.62)" />

          {/* Angled steel needle (dark metal shaft + crisp specular highlight) */}
          <path d="M22.2 40.3 L26.9 28.4 L29.7 29.4 L23.5 40.7 Z" fill="#525B69" />
          <path d="M22.7 39.8 L27.3 28.9 L28.4 29.3 L23.2 40.1 Z" fill="#DDE3EC" />

          {/* Plastic pushpin body rotated +22deg matching tactile reference */}
          <g transform="translate(30, 21) rotate(22)">
            {/* Lower flared collar underside */}
            <ellipse cx="0" cy="8.5" rx="11.2" ry="5.6" fill={palette.pinDeep} />
            {/* Lower flared collar dome */}
            <ellipse cx="0" cy="6.6" rx="11" ry="5.4" fill={palette.pinDark} />
            <ellipse cx="-0.8" cy="5.5" rx="9.4" ry="4.2" fill={palette.pinMain} />
            {/* Collar bright specular arc */}
            <path
              d="M-8.5 5.4 C-6.5 2.4, -1.8 1.9, 1.8 2.6 C-1.4 3.4, -5.2 4.4, -7.2 6.8 Z"
              fill={palette.pinSheen}
              opacity="0.72"
            />

            {/* Cylindrical waist / stem */}
            <path
              d="M-6.2 -7.2 L6.2 -7.2 L7.2 5.4 C4.8 7.5, -4.8 7.5, -7.2 5.4 Z"
              fill={palette.pinDark}
            />
            <path
              d="M-5.6 -7.2 L2.8 -7.2 L3.4 5.8 C0.5 6.9, -3.5 6.6, -6.2 5.3 Z"
              fill={palette.pinMain}
            />
            {/* Glossy vertical sheen along left flank of stem */}
            <path
              d="M-4.3 -5.4 L-1.9 -5.4 L-1.4 4.8 L-4.1 4.4 Z"
              fill={palette.pinSheen}
              opacity="0.52"
            />

            {/* Top head cap underside bevel */}
            <ellipse cx="0" cy="-7.2" rx="9.8" ry="5.3" fill={palette.pinDeep} />
            {/* Top head cap outer rim */}
            <ellipse cx="0" cy="-9.2" rx="9.8" ry="5.2" fill={palette.pinRim} />
            {/* Top recessed inner face */}
            <ellipse cx="0" cy="-9.4" rx="7.6" ry="3.7" fill={palette.pinMain} />
            {/* Glossy top-left highlight crescent */}
            <path
              d="M-6.4 -10.5 C-4.4 -12.6, 0.8 -12.9, 4.4 -11.4 C1.2 -11.7, -3.2 -11.3, -5.6 -9.4 Z"
              fill={palette.pinSheen}
              opacity="0.7"
            />
          </g>
        </svg>
      </div>

      {/* Subtle curled bottom-right paper light sweep (pure flat SVG, zero gradients) */}
      <svg
        viewBox="0 0 64 36"
        fill="none"
        className="pointer-events-none absolute bottom-0 right-0 w-16 h-9 overflow-hidden"
        style={{ borderBottomRightRadius: '38px 20px' }}
        aria-hidden="true"
      >
        <path
          d="M16 36 C38 35, 56 26, 64 12 L64 36 Z"
          fill={palette.curlLight}
          opacity="0.58"
        />
        <path
          d="M34 36 C49 34, 59 27, 64 18 L64 36 Z"
          fill={palette.curlShade}
          opacity="0.22"
        />
      </svg>

      {/* Date & Time Metadata Header */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {onSelectDate && !previewOnly ? (
            <button
              type="button"
              onClick={() => onSelectDate(reminder.date_key)}
              className="font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded-md cursor-pointer transition-opacity hover:opacity-80"
              style={{ backgroundColor: palette.pillBg, color: palette.ink }}
            >
              {reminder.date_key}
            </button>
          ) : (
            <span
              className="font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded-md"
              style={{ backgroundColor: palette.pillBg, color: palette.ink }}
            >
              {reminder.date_key}
            </span>
          )}

          {reminder.time_label && (
            <span
              className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded-md"
              style={{ backgroundColor: palette.pillBg, color: palette.muted }}
            >
              {reminder.time_label}
            </span>
          )}
        </div>

        {reminder.is_done && (
          <span
            className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md"
            style={{ backgroundColor: palette.pillBg, color: palette.muted }}
          >
            {labels.doneLabel}
          </span>
        )}
      </div>

      {/* Main Title & Optional Note */}
      <div className="space-y-1.5 min-h-[44px] pr-2">
        <h4
          className={`font-academic font-bold leading-snug break-words ${
            compact ? 'text-sm sm:text-[15px]' : 'text-[15px] sm:text-base'
          } ${reminder.is_done ? 'line-through opacity-75' : ''}`}
          style={{ color: palette.ink }}
        >
          {reminder.title}
        </h4>

        {reminder.note && (
          <p
            className={`text-xs leading-relaxed break-words whitespace-pre-line ${
              reminder.is_done ? 'line-through opacity-65' : ''
            }`}
            style={{ color: palette.muted }}
          >
            {reminder.note}
          </p>
        )}
      </div>

      {/* Interactive Footer: Done Toggle + 4-Color Quick Picker + Delete */}
      {!previewOnly && (
        <div className="mt-3.5 pt-2.5 flex items-center justify-between gap-2 relative z-10">
          {onToggleDone && (
            <button
              type="button"
              onClick={() => onToggleDone(reminder)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg cursor-pointer transition-opacity hover:opacity-80"
              style={{ backgroundColor: palette.pillBg, color: palette.ink }}
            >
              <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                {reminder.is_done ? (
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                ) : (
                  <polyline points="20 6 9 17 4 12" />
                )}
              </svg>
              <span>{reminder.is_done ? labels.reopen : labels.markDone}</span>
            </button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {/* 4-Color Quick Recolor Dots */}
            {onChangeColor && (
              <div className="flex items-center gap-1.5">
                {REMINDER_COLORS.map((c) => {
                  const isCurrent = reminder.color === c;
                  const swatchColor = STICKY_PALETTES[c].swatch;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        if (!isCurrent) onChangeColor(reminder, c);
                      }}
                      title={labels.colorNames[c]}
                      aria-label={labels.colorNames[c]}
                      className="w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-115 flex items-center justify-center"
                      style={{
                        backgroundColor: swatchColor,
                        boxShadow: isCurrent
                          ? `0 0 0 2px ${palette.paper}, 0 0 0 3.5px ${palette.ink}`
                          : 'inset 0 1px 1px rgba(255,255,255,0.6), 0 1px 3px rgba(24,26,31,0.28)',
                      }}
                    >
                      {isCurrent && (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: palette.ink }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(reminder)}
                title={labels.deleteLabel}
                aria-label={labels.deleteLabel}
                className="w-6 h-6 rounded-lg inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-75"
                style={{ backgroundColor: palette.pillBg, color: palette.ink }}
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18" />
                  <path d="M8 6V4h8v2" />
                  <path d="M19 6l-1 14H6L5 6" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
