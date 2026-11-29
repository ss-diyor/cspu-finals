import React from 'react';
import { isSafeAvatarUrl } from '../../lib/avatarPhoto';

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

export const LIVE_AVATAR_COUNT = 20;

/**
 * 20 crisp geometric character SVG avatars (8 original Buzzin characters + 12 new characters),
 * or an optional validated student-uploaded square photo avatar.
 * Zero emojis; purely vector SVG artwork or safe compact raster data URI.
 */
export const LiveAvatar: React.FC<{
  avatar: number;
  avatarUrl?: string | null;
  className?: string;
}> = ({
  avatar,
  avatarUrl,
  className = 'w-9 h-9',
}) => {
  if (isSafeAvatarUrl(avatarUrl)) {
    return (
      <img
        src={avatarUrl}
        alt=""
        draggable={false}
        className={`${className} rounded-full shrink-0 object-cover bg-[#EFEDE6]`}
      />
    );
  }

  const idx = ((Math.floor(avatar || 0) % LIVE_AVATAR_COUNT) + LIVE_AVATAR_COUNT) % LIVE_AVATAR_COUNT;

  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={`${className} rounded-full shrink-0`}
    >
      {/* 0: Orange Cat */}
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
      {/* 1: Puppy */}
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
      {/* 2: Panda */}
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
      {/* 3: Frog */}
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
      {/* 4: Owl */}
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
      {/* 5: Red Fox */}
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
      {/* 6: Bunny */}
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
      {/* 7: Robot */}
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
      {/* 8: Penguin */}
      {idx === 8 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#DFF3FF" />
          <ellipse cx="24" cy="28" rx="15" ry="16" fill="#23344D" />
          <ellipse cx="19" cy="29" rx="7" ry="10" fill="#FFFFFF" />
          <ellipse cx="29" cy="29" rx="7" ry="10" fill="#FFFFFF" />
          <circle cx="18" cy="24" r="2.3" fill="#1A1C3A" />
          <circle cx="30" cy="24" r="2.3" fill="#1A1C3A" />
          <path d="M19 29h10l-5 6z" fill="#F5B21B" />
        </>
      )}
      {/* 9: Koala */}
      {idx === 9 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#E4F7F0" />
          <circle cx="10" cy="22" r="8" fill="#8D99A6" />
          <circle cx="38" cy="22" r="8" fill="#8D99A6" />
          <circle cx="10" cy="22" r="4" fill="#F4C7D0" />
          <circle cx="38" cy="22" r="4" fill="#F4C7D0" />
          <circle cx="24" cy="27" r="14" fill="#A0ACB9" />
          <circle cx="17" cy="25" r="2.2" fill="#1A1C3A" />
          <circle cx="31" cy="25" r="2.2" fill="#1A1C3A" />
          <ellipse cx="24" cy="30" rx="3.8" ry="5.2" fill="#2B303A" />
        </>
      )}
      {/* 10: Tiger */}
      {idx === 10 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FFF2D6" />
          <circle cx="12" cy="14" r="6" fill="#F2992E" />
          <circle cx="36" cy="14" r="6" fill="#F2992E" />
          <circle cx="24" cy="27" r="15" fill="#F2992E" />
          <path d="M24 12v6M19 14l2 5M29 14l-2 5" stroke="#1A1C3A" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M10 27h5M33 27h5" stroke="#1A1C3A" strokeWidth="2.2" strokeLinecap="round" />
          <ellipse cx="24" cy="33" rx="7" ry="5" fill="#FFF7E8" />
          <circle cx="18" cy="25" r="2.3" fill="#1A1C3A" />
          <circle cx="30" cy="25" r="2.3" fill="#1A1C3A" />
          <path d="M21.5 30h5l-2.5 3z" fill="#E8453C" />
        </>
      )}
      {/* 11: Chick */}
      {idx === 11 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#E8EEFF" />
          <path d="M24 14c-3-6 2-8 2-8s4 3 1 8z" fill="#F5B21B" />
          <circle cx="24" cy="28" r="15" fill="#FFD147" />
          <circle cx="18" cy="26" r="2.4" fill="#1A1C3A" />
          <circle cx="30" cy="26" r="2.4" fill="#1A1C3A" />
          <circle cx="14" cy="30" r="2.4" fill="#F99F8F" />
          <circle cx="34" cy="30" r="2.4" fill="#F99F8F" />
          <ellipse cx="24" cy="31" rx="4.5" ry="3" fill="#F06A28" />
        </>
      )}
      {/* 12: Bear */}
      {idx === 12 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FCECE2" />
          <circle cx="12" cy="14" r="6" fill="#8C5A3C" />
          <circle cx="36" cy="14" r="6" fill="#8C5A3C" />
          <circle cx="12" cy="14" r="3" fill="#D9B391" />
          <circle cx="36" cy="14" r="3" fill="#D9B391" />
          <circle cx="24" cy="27" r="15" fill="#8C5A3C" />
          <ellipse cx="24" cy="32" rx="7.5" ry="5.5" fill="#E5C3A6" />
          <circle cx="18" cy="25" r="2.3" fill="#1A1C3A" />
          <circle cx="30" cy="25" r="2.3" fill="#1A1C3A" />
          <ellipse cx="24" cy="30" rx="3.2" ry="2.2" fill="#1A1C3A" />
        </>
      )}
      {/* 13: Teal Dino */}
      {idx === 13 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#EAF8E2" />
          <path d="M18 13l3-6 4 5 4-5 3 6z" fill="#F5B21B" />
          <rect x="10" y="13" width="28" height="26" rx="13" fill="#2CA58D" />
          <circle cx="18" cy="24" r="3.4" fill="#FFFFFF" />
          <circle cx="30" cy="24" r="3.4" fill="#FFFFFF" />
          <circle cx="18.6" cy="24" r="1.8" fill="#1A1C3A" />
          <circle cx="30.6" cy="24" r="1.8" fill="#1A1C3A" />
          <path d="M17 32q7 5 14 0" stroke="#1A1C3A" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </>
      )}
      {/* 14: Astronaut */}
      {idx === 14 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#E6E4FF" />
          <circle cx="24" cy="26" r="16" fill="#FFFFFF" />
          <rect x="12" y="17" width="24" height="15" rx="7.5" fill="#1D3557" />
          <circle cx="19" cy="24.5" r="2.2" fill="#FFFFFF" />
          <circle cx="29" cy="24.5" r="2.2" fill="#FFFFFF" />
          <path d="M15 19.5h4" stroke="#6FA3E0" strokeWidth="2" strokeLinecap="round" />
          <rect x="14" y="37" width="20" height="4" rx="2" fill="#E8453C" />
        </>
      )}
      {/* 15: Berry Octopus */}
      {idx === 15 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#DFF6F5" />
          <circle cx="13" cy="36" r="4.5" fill="#E65C7B" />
          <circle cx="20.5" cy="38" r="4.5" fill="#E65C7B" />
          <circle cx="27.5" cy="38" r="4.5" fill="#E65C7B" />
          <circle cx="35" cy="36" r="4.5" fill="#E65C7B" />
          <ellipse cx="24" cy="24" rx="14" ry="13" fill="#E65C7B" />
          <circle cx="18.5" cy="24" r="2.5" fill="#1A1C3A" />
          <circle cx="29.5" cy="24" r="2.5" fill="#1A1C3A" />
          <circle cx="14.5" cy="27.5" r="2.2" fill="#F9A8B8" />
          <circle cx="33.5" cy="27.5" r="2.2" fill="#F9A8B8" />
          <path d="M21 29q3 2.5 6 0" stroke="#1A1C3A" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {/* 16: Lion */}
      {idx === 16 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FFF4D9" />
          <circle cx="24" cy="26" r="17" fill="#D97724" />
          <circle cx="13" cy="14" r="5" fill="#D97724" />
          <circle cx="35" cy="14" r="5" fill="#D97724" />
          <circle cx="24" cy="27" r="12.5" fill="#F6B94E" />
          <circle cx="19" cy="25.5" r="2.2" fill="#1A1C3A" />
          <circle cx="29" cy="25.5" r="2.2" fill="#1A1C3A" />
          <path d="M21.5 29.5h5l-2.5 3z" fill="#8C4315" />
          <path d="M21 34q3 2 6 0" stroke="#8C4315" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </>
      )}
      {/* 17: Blue Whale */}
      {idx === 17 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#DFF1FF" />
          <path d="M24 14V8m0 0c-3-3-6-1-6 1m6-1c3-3 6-1 6 1" stroke="#60A5FA" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <ellipse cx="24" cy="28" rx="16" ry="13" fill="#3B82F6" />
          <path d="M10 31q14 10 28 0q-4 9-14 9q-10 0-14-9z" fill="#DBEAFE" />
          <circle cx="17" cy="26" r="2.3" fill="#1A1C3A" />
          <circle cx="31" cy="26" r="2.3" fill="#1A1C3A" />
          <path d="M20 31q4 3 8 0" stroke="#1A1C3A" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {/* 18: Raccoon */}
      {idx === 18 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#E7F3EE" />
          <path d="M10 21 12 8 22 14zM38 21 36 8 26 14z" fill="#64748B" />
          <circle cx="24" cy="27" r="15" fill="#94A3B8" />
          <ellipse cx="17.5" cy="26" rx="5.5" ry="4.5" fill="#2D3748" />
          <ellipse cx="30.5" cy="26" rx="5.5" ry="4.5" fill="#2D3748" />
          <circle cx="18" cy="26" r="2" fill="#FFFFFF" />
          <circle cx="30" cy="26" r="2" fill="#FFFFFF" />
          <circle cx="18" cy="26" r="1" fill="#1A1C3A" />
          <circle cx="30" cy="26" r="1" fill="#1A1C3A" />
          <ellipse cx="24" cy="33" rx="6.5" ry="4.8" fill="#FFFFFF" />
          <ellipse cx="24" cy="31.5" rx="2.8" ry="2" fill="#1A1C3A" />
        </>
      )}
      {/* 19: Honey Bee */}
      {idx === 19 && (
        <>
          <circle cx="24" cy="24" r="24" fill="#FFF8D6" />
          <ellipse cx="11" cy="26" rx="6" ry="5" fill="#FFFFFF" />
          <ellipse cx="37" cy="26" rx="6" ry="5" fill="#FFFFFF" />
          <path d="M19 15l-3-6M29 15l3-6" stroke="#1A1C3A" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="8.5" r="2.2" fill="#1A1C3A" />
          <circle cx="32" cy="8.5" r="2.2" fill="#1A1C3A" />
          <ellipse cx="24" cy="28" rx="13" ry="13.5" fill="#FACC15" />
          <rect x="12.5" y="31" width="23" height="3.2" rx="1.6" fill="#1A1C3A" />
          <rect x="15" y="36" width="18" height="2.8" rx="1.4" fill="#1A1C3A" />
          <circle cx="18.5" cy="24.5" r="2.3" fill="#1A1C3A" />
          <circle cx="29.5" cy="24.5" r="2.3" fill="#1A1C3A" />
          <circle cx="15" cy="27.5" r="2" fill="#F99F8F" />
          <circle cx="33" cy="27.5" r="2" fill="#F99F8F" />
        </>
      )}
    </svg>
  );
};
