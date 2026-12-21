import React from 'react';
import type { Quiz } from '../types/quiz';

export type FolderColorId = 'amber' | 'rose' | 'obsidian' | 'navy' | 'emerald';

export const FOLDER_COLORS: Array<{
  id: FolderColorId;
  swatchHex: string;
  label: string;
}> = [
  { id: 'amber', swatchHex: '#EFC135', label: 'Amber' },
  { id: 'rose', swatchHex: '#F12689', label: 'Rose' },
  { id: 'obsidian', swatchHex: '#22252A', label: 'Obsidian' },
  { id: 'navy', swatchHex: '#1D3557', label: 'Navy' },
  { id: 'emerald', swatchHex: '#1F6B48', label: 'Emerald' },
];

const FOLDER_COLORS_STORAGE_KEY = 'cspu_quiz_folder_colors_v1';

// Palette for the bold front mini-card artwork inside the translucent pocket
// (creates the authentic tinted blurred silhouette seen through the frosted plastic)
const CARD_ART_PALETTES = [
  { band: '#1D6B82', accent: '#E45735', wave: '#368DA6', ink: '#143844' },
  { band: '#1D3557', accent: '#D98B2B', wave: '#3A5E91', ink: '#162742' },
  { band: '#1F6B48', accent: '#E06D3B', wave: '#388E66', ink: '#13442E' },
  { band: '#7D3C5C', accent: '#E5A93B', wave: '#A25B7E', ink: '#4A2136' },
];

export function getDefaultFolderColor(subjectKey: string): FolderColorId {
  let hash = 0;
  for (let i = 0; i < subjectKey.length; i++) {
    hash = (hash * 31 + subjectKey.charCodeAt(i)) >>> 0;
  }
  return FOLDER_COLORS[hash % FOLDER_COLORS.length].id;
}

export function readStoredFolderColors(): Record<string, FolderColorId> {
  try {
    const raw = window.localStorage.getItem(FOLDER_COLORS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const validIds = new Set<string>(FOLDER_COLORS.map((c) => c.id));
    const clean: Record<string, FolderColorId> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && validIds.has(v)) {
        clean[k] = v as FolderColorId;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredFolderColors(map: Record<string, FolderColorId>): void {
  try {
    window.localStorage.setItem(FOLDER_COLORS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function hashArtIndex(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 33 + seed.charCodeAt(i)) >>> 0;
  }
  return h % CARD_ART_PALETTES.length;
}

interface SubjectFolderCardProps {
  subjectKey: string;
  title: string;
  quizzes: Quiz[];
  totalQuestions: number;
  publicCount: number;
  archivedOnly?: boolean;
  color: FolderColorId;
  onChangeColor: (next: FolderColorId) => void;
  /** 'shelf' = closed/hover-peeking grid card; 'stage' = opened interactive showcase */
  mode: 'shelf' | 'stage';
  /** In 'stage' mode, controls whether cover is swung open */
  isOpen?: boolean;
  /** Called when clicking the folder (opens subject in shelf mode, or toggles cover in stage mode) */
  onFolderClick: () => void;
  /** Optional direct click on a slid-out quiz card in 'stage' mode */
  onQuizCardClick?: (quizId: string) => void;
  labels: {
    quizzesUnit: string;
    questionsUnit: string;
    publicBadge: string;
    archivedBadge: string;
    openHint: string;
    closeHint: string;
    colorLabel: string;
  };
}

export const SubjectFolderCard: React.FC<SubjectFolderCardProps> = ({
  subjectKey,
  title,
  quizzes,
  totalQuestions,
  publicCount,
  archivedOnly = false,
  color,
  onChangeColor,
  mode,
  isOpen = false,
  onFolderClick,
  onQuizCardClick,
  labels,
}) => {
  const leadQuiz = quizzes[0];
  const secondQuiz = quizzes[1];
  const art = CARD_ART_PALETTES[hashArtIndex(leadQuiz?.id ?? subjectKey)];
  const openState = mode === 'stage' && isOpen;

  const handleCardKeyDown = (e: React.KeyboardEvent, quizId: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      onQuizCardClick?.(quizId);
    }
  };

  const folderGraphic = (
    <div
      className={`qf-folder qf-theme-${color} ${
        mode === 'shelf' ? 'is-shelf' : openState ? 'is-open' : 'is-shelf'
      }`}
    >
      {/* Layer 1: Solid Back Plate */}
      <div className="qf-back" aria-hidden="true" />

      {/* Layer 2a: Rear Ivory Archival Sheet (2nd quiz or Subject Summary card) */}
      <div
        role={openState && secondQuiz && onQuizCardClick ? 'button' : undefined}
        tabIndex={openState && secondQuiz && onQuizCardClick ? 0 : undefined}
        onClick={
          openState && secondQuiz && onQuizCardClick
            ? (e) => {
                e.stopPropagation();
                onQuizCardClick(secondQuiz.id);
              }
            : undefined
        }
        onKeyDown={
          openState && secondQuiz && onQuizCardClick
            ? (e) => handleCardKeyDown(e, secondQuiz.id)
            : undefined
        }
        title={openState && secondQuiz ? secondQuiz.title : undefined}
        className={`qf-sheet qf-sheet-rear ${
          openState && secondQuiz && onQuizCardClick ? 'qf-sheet-clickable' : ''
        }`}
      >
        <div className="qf-sheet-stamp-frame">
          <div className="flex items-start justify-between gap-1.5">
            <span
              className="text-[8.5px] font-mono-tabular font-bold uppercase tracking-[0.08em] px-1.5 py-0.5 rounded"
              style={{
                backgroundColor: 'rgba(29, 53, 87, 0.09)',
                color: '#1D3557',
              }}
            >
              {secondQuiz ? 'TEST 02' : 'CSPU'}
            </span>
            <span
              className="w-2 h-2 rounded-full shrink-0 mt-0.5"
              style={{
                backgroundColor: secondQuiz?.is_public ? '#1F6B48' : '#8C95A5',
              }}
            />
          </div>

          <div className="my-auto py-2">
            <div
              className="font-academic text-[11px] font-bold leading-snug line-clamp-3"
              style={{ color: '#1A202B' }}
            >
              {secondQuiz ? secondQuiz.title : title}
            </div>
            <div className="mt-2 space-y-1 opacity-45" aria-hidden="true">
              <div className="h-[2px] w-4/5 rounded-full" style={{ backgroundColor: '#1D3557' }} />
              <div className="h-[2px] w-3/5 rounded-full" style={{ backgroundColor: '#1D3557' }} />
            </div>
          </div>

          <div
            className="flex items-end justify-between pt-1.5 border-t"
            style={{ borderColor: 'rgba(24, 28, 36, 0.1)' }}
          >
            <span
              className="font-mono-tabular text-[15px] font-bold leading-none"
              style={{ color: '#1D3557' }}
            >
              {secondQuiz ? (secondQuiz.question_count ?? 0) : totalQuestions}
            </span>
            <span
              className="font-mono-tabular text-[8.5px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: '#647082' }}
            >
              {labels.questionsUnit}
            </span>
          </div>
        </div>
      </div>

      {/* Layer 2b: Front Vivid Academic Card (Top quiz — creates authentic blurred silhouette inside frosted cover) */}
      <div
        role={openState && leadQuiz && onQuizCardClick ? 'button' : undefined}
        tabIndex={openState && leadQuiz && onQuizCardClick ? 0 : undefined}
        onClick={
          openState && leadQuiz && onQuizCardClick
            ? (e) => {
                e.stopPropagation();
                onQuizCardClick(leadQuiz.id);
              }
            : undefined
        }
        onKeyDown={
          openState && leadQuiz && onQuizCardClick
            ? (e) => handleCardKeyDown(e, leadQuiz.id)
            : undefined
        }
        title={openState && leadQuiz ? leadQuiz.title : undefined}
        className={`qf-sheet qf-sheet-front ${
          openState && leadQuiz && onQuizCardClick ? 'qf-sheet-clickable' : ''
        }`}
      >
        <div className="w-full h-full p-1.5 flex flex-col">
          {/* Colorful Academic Top Band (gives rich depth behind translucent blur) */}
          <div
            className="relative rounded-[6px] p-2.5 flex-1 flex flex-col justify-between overflow-hidden"
            style={{ backgroundColor: art.band, color: '#FFFFFF' }}
          >
            {/* Geometric academic motif backdrop */}
            <svg
              aria-hidden="true"
              viewBox="0 0 120 96"
              className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
              preserveAspectRatio="none"
            >
              <circle cx="98" cy="18" r="24" fill={art.accent} />
              <path
                d="M0 64 Q 30 48, 60 64 T 120 64 L 120 96 L 0 96 Z"
                fill={art.wave}
              />
              <path
                d="M0 78 Q 30 66, 60 78 T 120 78 L 120 96 L 0 96 Z"
                fill="#FFFFFF"
                fillOpacity="0.22"
              />
            </svg>

            <div className="relative z-10 flex items-center justify-between gap-1">
              <span
                className="font-mono-tabular text-[8.5px] font-bold uppercase tracking-[0.07em] px-1.5 py-0.5 rounded"
                style={{ backgroundColor: 'rgba(255,255,255,0.22)', color: '#FFFFFF' }}
              >
                {quizzes.length > 2 ? `+${quizzes.length - 1}` : 'TEST 01'}
              </span>
              {leadQuiz?.is_public && (
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: '#7BF1A8' }}
                />
              )}
            </div>

            <div className="relative z-10 my-auto py-1">
              <div
                className="font-academic text-[11.5px] font-bold leading-snug line-clamp-3"
                style={{ color: '#FFFFFF' }}
              >
                {leadQuiz?.title ?? title}
              </div>
            </div>

            <div className="relative z-10 flex items-baseline justify-between gap-1">
              <span
                className="font-mono-tabular text-[18px] font-extrabold leading-none"
                style={{ color: '#FFFFFF' }}
              >
                {leadQuiz?.question_count ?? totalQuestions}
              </span>
              <span
                className="font-mono-tabular text-[8.5px] font-semibold uppercase tracking-[0.05em] opacity-90"
                style={{ color: '#FFFFFF' }}
              >
                {labels.questionsUnit}
              </span>
            </div>
          </div>

          {/* Crisp Cream Bottom Stamp Strip */}
          <div className="pt-1.5 px-1 flex items-center justify-between gap-1">
            <span
              className="font-mono-tabular text-[8.5px] font-bold uppercase tracking-[0.06em] truncate"
              style={{ color: art.ink }}
            >
              CSPU FINALS
            </span>
            <span
              className="font-mono-tabular text-[8.5px] font-semibold shrink-0"
              style={{ color: '#647082' }}
            >
              {leadQuiz ? `${leadQuiz.default_time_limit_sec}s` : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Layer 3: Translucent Frosted Polypropylene Front Cover */}
      <div
        className="qf-front"
        onClick={
          mode === 'stage'
            ? (e) => {
                e.stopPropagation();
                onFolderClick();
              }
            : undefined
        }
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="qf-cover-pill font-mono-tabular">
            {quizzes.length}
          </span>
          {archivedOnly ? (
            <span className="qf-cover-pill text-[9.5px]">{labels.archivedBadge}</span>
          ) : publicCount > 0 ? (
            <span className="qf-cover-pill text-[9.5px]">
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'currentColor', opacity: 0.85 }}
              />
              <span>{publicCount}</span>
            </span>
          ) : null}
        </div>

        <div className="mt-auto">
          <div className="qf-cover-title">{title}</div>
          <div className="qf-cover-sub font-mono-tabular">
            {quizzes.length} {labels.quizzesUnit} · {totalQuestions} {labels.questionsUnit}
          </div>
        </div>

        {/* Two delicate embossed plastic grooves along the bottom edge */}
        <div className="qf-grooves" aria-hidden="true">
          <span />
          <span />
        </div>
      </div>
    </div>
  );

  if (mode === 'stage') {
    return (
      <div className="flex flex-col items-start gap-4">
        <div
          className="qf-stage-wrap cursor-pointer"
          role="button"
          tabIndex={0}
          aria-label={openState ? labels.closeHint : labels.openHint}
          title={openState ? labels.closeHint : labels.openHint}
          onClick={onFolderClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onFolderClick();
            }
          }}
        >
          {folderGraphic}
        </div>

        <div
          className="flex items-center gap-2.5 pl-1"
          role="radiogroup"
          aria-label={labels.colorLabel}
        >
          {FOLDER_COLORS.map((swatch) => {
            const selected = swatch.id === color;
            return (
              <button
                key={swatch.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${labels.colorLabel}: ${swatch.label}`}
                title={swatch.label}
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeColor(swatch.id);
                }}
                className={`qf-swatch qf-swatch-lg ${selected ? 'is-selected' : ''}`}
                style={{ backgroundColor: swatch.swatchHex }}
              />
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="qf-shelf-tile group">
      <button
        type="button"
        onClick={onFolderClick}
        aria-label={`${title} (${quizzes.length} ${labels.quizzesUnit})`}
        title={labels.openHint}
        className="qf-folder-trigger mx-auto"
      >
        {folderGraphic}
      </button>

      {/* Swatch row directly beneath the folder — exact visual signature from the video */}
      <div className="qf-shelf-footer mt-5 w-full flex items-center justify-between gap-2 pt-2.5">
        <div
          className="flex items-center gap-2"
          role="radiogroup"
          aria-label={labels.colorLabel}
        >
          {FOLDER_COLORS.map((swatch) => {
            const selected = swatch.id === color;
            return (
              <button
                key={swatch.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${labels.colorLabel}: ${swatch.label}`}
                title={swatch.label}
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeColor(swatch.id);
                }}
                className={`qf-swatch ${selected ? 'is-selected' : ''}`}
                style={{ backgroundColor: swatch.swatchHex }}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={onFolderClick}
          className="text-[11.5px] font-semibold text-[#4E5563] hover:text-[#1D3557] cursor-pointer transition-colors"
        >
          {labels.openHint}
        </button>
      </div>
    </div>
  );
};
