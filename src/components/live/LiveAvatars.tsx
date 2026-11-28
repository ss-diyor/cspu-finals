import React from 'react';

export interface LiveTileTheme {
  bg: string;
  text: string;
  iconFill: string;
  label: string;
}

/**
 * Iconic Kahoot / Buzzin solid flat tile palette (zero gradients, zero borderlines).
 */
export const LIVE_TILE_THEMES: LiveTileTheme[] = [
  { bg: '#E8453C', text: '#FFFFFF', iconFill: '#FFFFFF', label: 'A' },
  { bg: '#2E5BFF', text: '#FFFFFF', iconFill: '#FFFFFF', label: 'B' },
  { bg: '#F5B21B', text: '#181A1F', iconFill: '#181A1F', label: 'C' },
  { bg: '#17A673', text: '#FFFFFF', iconFill: '#FFFFFF', label: 'D' },
  { bg: '#7C4DFF', text: '#FFFFFF', iconFill: '#FFFFFF', label: 'E' },
  { bg: '#0E9AA7', text: '#FFFFFF', iconFill: '#FFFFFF', label: 'F' },
];

export function getLiveTileTheme(index: number): LiveTileTheme {
  return LIVE_TILE_THEMES[index % LIVE_TILE_THEMES.length];
}

export const LiveOptionShape: React.FC<{ index: number; className?: string }> = ({
  index,
  className = 'w-9 h-9 shrink-0',
}) => {
  const theme = getLiveTileTheme(index);
  const shapeIdx = index % 6;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill={theme.iconFill}>
      {shapeIdx === 0 && <path d="M12 3 22 20H2z" />}
      {shapeIdx === 1 && <path d="M12 2 22 12 12 22 2 12z" />}
      {shapeIdx === 2 && <circle cx="12" cy="12" r="10" />}
      {shapeIdx === 3 && <rect x="3" y="3" width="18" height="18" rx="2" />}
      {shapeIdx === 4 && <path d="M12 2 22 9.5 18.2 21H5.8L2 9.5z" />}
      {shapeIdx === 5 && <path d="M7 3h10l5 9-5 9H7l-5-9z" />}
    </svg>
  );
};

export const LIVE_AVATAR_COUNT = 8;

/**
 * 8 crisp geometric character SVG avatars ported directly from project-buzzin.
 * Zero emojis; purely vector SVG artwork.
 */
export const LiveAvatar: React.FC<{ avatar: number; className?: string }> = ({
  avatar,
  className = 'w-9 h-9',
}) => {
  const idx = ((Math.floor(avatar || 0) % 8) + 8) % 8;

  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={`${className} rounded-full shrink-0`}
    >
      {idx === 0 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FFE7C7" />
          <path d="M10 22 12 6 23 13zM38 22 36 6 25 13z" fill="#F2994A" />
          <circle cx="24" cy="27" r="15" fill="#F2994A" />
          <circle cx="18" cy="26" r="2.4" fill="#1A1C3A" />
          <circle cx="30" cy="26" r="2.4" fill="#1A1C3A" />
          <path d="M22 31h4l-2 3z" fill="#E8453C" />
        </>
      )}
      {idx === 1 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#E3F0FF" />
          <ellipse cx="11" cy="25" rx="5" ry="10" fill="#8B5E3C" />
          <ellipse cx="37" cy="25" rx="5" ry="10" fill="#8B5E3C" />
          <circle cx="24" cy="27" r="14" fill="#D2A673" />
          <circle cx="18" cy="26" r="2.4" fill="#1A1C3A" />
          <circle cx="30" cy="26" r="2.4" fill="#1A1C3A" />
          <ellipse cx="24" cy="32" rx="4" ry="3" fill="#1A1C3A" />
        </>
      )}
      {idx === 2 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#E8F7EE" />
          <circle cx="13" cy="13" r="6" fill="#1A1C3A" />
          <circle cx="35" cy="13" r="6" fill="#1A1C3A" />
          <circle cx="24" cy="27" r="15" fill="#FFFFFF" />
          <ellipse cx="18" cy="26" rx="4.5" ry="5.5" fill="#1A1C3A" />
          <ellipse cx="30" cy="26" rx="4.5" ry="5.5" fill="#1A1C3A" />
          <circle cx="18" cy="25" r="1.6" fill="#FFFFFF" />
          <circle cx="30" cy="25" r="1.6" fill="#FFFFFF" />
          <ellipse cx="24" cy="33" rx="3" ry="2" fill="#1A1C3A" />
        </>
      )}
      {idx === 3 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FFF3D6" />
          <ellipse cx="24" cy="29" rx="17" ry="14" fill="#3DBE7A" />
          <circle cx="15" cy="16" r="7" fill="#3DBE7A" />
          <circle cx="33" cy="16" r="7" fill="#3DBE7A" />
          <circle cx="15" cy="16" r="4" fill="#FFFFFF" />
          <circle cx="33" cy="16" r="4" fill="#FFFFFF" />
          <circle cx="15" cy="16" r="2" fill="#1A1C3A" />
          <circle cx="33" cy="16" r="2" fill="#1A1C3A" />
          <path d="M15 33q9 6 18 0" stroke="#1A1C3A" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {idx === 4 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#EDE7FF" />
          <path d="M10 20 12 6 22 13zM38 20 36 6 26 13z" fill="#8C6BD9" />
          <circle cx="24" cy="27" r="15" fill="#8C6BD9" />
          <circle cx="17" cy="25" r="7" fill="#FFFFFF" />
          <circle cx="31" cy="25" r="7" fill="#FFFFFF" />
          <circle cx="17" cy="25" r="3.2" fill="#1A1C3A" />
          <circle cx="31" cy="25" r="3.2" fill="#1A1C3A" />
          <path d="M21 31h6l-3 6z" fill="#F5B21B" />
        </>
      )}
      {idx === 5 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FFE4DC" />
          <path d="M9 22 13 5 23 14zM39 22 35 5 25 14z" fill="#E8573C" />
          <circle cx="24" cy="27" r="15" fill="#E8573C" />
          <path d="M9 29q15 16 30 0q-4 9-15 9q-11 0-15-9z" fill="#FFFFFF" />
          <circle cx="18" cy="26" r="2.4" fill="#1A1C3A" />
          <circle cx="30" cy="26" r="2.4" fill="#1A1C3A" />
          <circle cx="24" cy="34" r="2.2" fill="#1A1C3A" />
        </>
      )}
      {idx === 6 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FFE8F1" />
          <ellipse cx="17" cy="12" rx="4.5" ry="11" fill="#FFFFFF" />
          <ellipse cx="31" cy="12" rx="4.5" ry="11" fill="#FFFFFF" />
          <ellipse cx="17" cy="13" rx="2" ry="7" fill="#F9A8C7" />
          <ellipse cx="31" cy="13" rx="2" ry="7" fill="#F9A8C7" />
          <circle cx="24" cy="30" r="14" fill="#FFFFFF" />
          <circle cx="18" cy="28" r="2.4" fill="#1A1C3A" />
          <circle cx="30" cy="28" r="2.4" fill="#1A1C3A" />
          <circle cx="24" cy="33" r="2" fill="#F26D9A" />
        </>
      )}
      {idx === 7 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#E6EEFF" />
          <path d="M24 14V7" stroke="#8FA5C9" strokeWidth="2.5" />
          <circle cx="24" cy="6" r="3" fill="#E8453C" />
          <rect x="9" y="14" width="30" height="26" rx="7" fill="#8FA5C9" />
          <circle cx="18" cy="26" r="5" fill="#FFFFFF" />
          <circle cx="30" cy="26" r="5" fill="#FFFFFF" />
          <circle cx="18" cy="26" r="2.2" fill="#1A1C3A" />
          <circle cx="30" cy="26" r="2.2" fill="#1A1C3A" />
          <rect x="16" y="34" width="16" height="3" rx="1.5" fill="#1A1C3A" />
        </>
      )}
    </svg>
  );
};
