import React, { createContext, useContext } from 'react';
import type { ButtonCapStyle } from '../types/quiz';

export type EffectiveCapStyle = Exclude<ButtonCapStyle, 'auto'>;

interface SnowCapsContextValue {
  enabled: boolean;
  style: EffectiveCapStyle;
}

const SnowCapsContext = createContext<SnowCapsContextValue>({
  enabled: false,
  style: 'snow',
});

export const SnowCapsProvider: React.FC<{
  enabled: boolean;
  style?: EffectiveCapStyle;
  children: React.ReactNode;
}> = ({ enabled, style = 'snow', children }) => (
  <SnowCapsContext.Provider value={{ enabled, style }}>{children}</SnowCapsContext.Provider>
);

export function useSnowCapsEnabled(): boolean {
  return useContext(SnowCapsContext).enabled;
}

export function useButtonCapStyle(): EffectiveCapStyle {
  return useContext(SnowCapsContext).style;
}

/**
 * Crisp icon for the Admin toggle button (snow drift + hanging icicles)
 */
export const SnowCapIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.85"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M3 9.5C3 7.8 4.6 6.5 6.8 6.8c1.3-1.4 3.7-1.6 5.2-.3 1.6-1.2 4.1-1 5.4.4 2-.2 3.6 1 3.6 2.6 0 1.3-1 2.2-2.4 2.2H5.4C4 11.7 3 10.8 3 9.5Z" />
    <path d="M6.5 11.7 7.8 17l1.3-5.3" />
    <path d="M11 11.7 12.2 19l1.3-7.3" />
    <path d="M15.8 11.7 16.9 16l1.1-4.3" />
  </svg>
);

export type SnowCapVariant = 'button' | 'wide' | 'compact';

interface SnowCapGraphicProps {
  variant?: SnowCapVariant;
  style?: EffectiveCapStyle;
  className?: string;
}

/* ============================================================================
   Non-distorting Botanical & Festive Accent Ornaments (Spring, Autumn, Festive)
   ============================================================================ */

const BlossomCluster: React.FC<{ size?: number; flip?: boolean; offsetY?: number }> = ({
  size = 18,
  flip = false,
  offsetY = 0,
}) => (
  <svg
    aria-hidden="true"
    width={size}
    height={size}
    viewBox="0 0 28 28"
    fill="none"
    className="shrink-0"
    style={{
      transform: `translateY(${offsetY}px)${flip ? ' scaleX(-1)' : ''}`,
      filter: 'drop-shadow(0 1px 1.8px rgba(42, 24, 34, 0.22))',
    }}
  >
    {/* Tiny sage leaf behind bloom */}
    <path d="M4 17 C2 11 8 8 13 13 C9 17 5 18 4 17 Z" fill="#7CA36E" />
    <path d="M18 19 C22 14 27 16 25 22 C21 23 18 21 18 19 Z" fill="#8FB57E" />
    {/* 5-petal sakura bloom */}
    <g transform="translate(14 13)">
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse
          key={deg}
          cx="0"
          cy="-5.2"
          rx="3.3"
          ry="4.9"
          fill="#FAD0DF"
          stroke="#FFF7FA"
          strokeWidth="0.6"
          transform={`rotate(${deg})`}
        />
      ))}
      <circle cx="0" cy="0" r="2.6" fill="#F2B84B" />
      <circle cx="0" cy="0" r="1.1" fill="#FFF3C4" />
    </g>
  </svg>
);

const AutumnLeafCluster: React.FC<{ size?: number; flip?: boolean; tone?: 0 | 1 | 2 }> = ({
  size = 19,
  flip = false,
  tone = 0,
}) => {
  const fills = [
    { main: '#D9862B', sub: '#E7B44A', vein: '#FCE2A6' },
    { main: '#BD4B26', sub: '#DF8B32', vein: '#F7C99B' },
    { main: '#CC6B27', sub: '#A33F24', vein: '#F9D3A0' },
  ][tone];
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      className="shrink-0"
      style={{
        transform: flip ? 'scaleX(-1)' : undefined,
        filter: 'drop-shadow(0 1px 1.8px rgba(46, 24, 12, 0.24))',
      }}
    >
      {/* Secondary golden leaf */}
      <path d="M5 10 C8 4 16 5 17 13 C11 16 6 14 5 10 Z" fill={fills.sub} />
      {/* Primary tapered autumn leaf */}
      <path d="M14 5 C21 8 24 16 17 23 C10 19 9 11 14 5 Z" fill={fills.main} />
      <path d="M14.5 7 L16.8 21" stroke={fills.vein} strokeWidth="0.9" strokeLinecap="round" />
    </svg>
  );
};

const FestiveDrop: React.FC<{ color: string; isStar?: boolean; dropH?: number }> = ({
  color,
  isStar = false,
  dropH = 12,
}) => (
  <svg
    aria-hidden="true"
    width="14"
    height={dropH + 10}
    viewBox={`0 0 14 ${dropH + 10}`}
    fill="none"
    className="shrink-0"
    style={{ filter: 'drop-shadow(0 1px 2px rgba(24, 26, 31, 0.25))' }}
  >
    <line x1="7" y1="0" x2="7" y2={dropH} stroke="#B89447" strokeWidth="1" />
    {isStar ? (
      <path
        d={`M7 ${dropH - 2} L8.5 ${dropH + 2.2} L12.8 ${dropH + 3.6} L8.5 ${dropH + 5} L7 ${dropH + 9.2} L5.5 ${dropH + 5} L1.2 ${dropH + 3.6} L5.5 ${dropH + 2.2} Z`}
        fill={color}
        stroke="#FFF8E2"
        strokeWidth="0.6"
      />
    ) : (
      <>
        <rect x="5.4" y={dropH - 0.5} width="3.2" height="2" rx="0.6" fill="#9E7B34" />
        <circle cx="7" cy={dropH + 4} r="3.2" fill={color} stroke="#FFF8E2" strokeWidth="0.7" />
        <circle cx="6" cy={dropH + 3} r="1" fill="#FFFFFF" fillOpacity="0.85" />
      </>
    )}
  </svg>
);

const SpringCapGraphic: React.FC<{ variant: SnowCapVariant; className?: string }> = ({
  variant,
  className = '',
}) => {
  const isCompact = variant === 'compact';
  const isWide = variant === 'wide';
  const bloomSize = isCompact ? 14 : 18;
  const count = isWide ? 6 : isCompact ? 2 : 3;

  return (
    <div className={`no-print pointer-events-none select-none relative w-full ${className}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 240 16"
        preserveAspectRatio="none"
        className="block w-full h-[11px]"
        style={{ filter: 'drop-shadow(0 1px 1.5px rgba(34, 52, 30, 0.22))' }}
      >
        <path
          d="M4,8 C42,3 78,12 120,7 C162,2 198,11 236,7"
          fill="none"
          stroke="#6E8E5E"
          strokeWidth="2.1"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
        />
      </svg>
      <div
        className={`absolute inset-x-1 -top-[4px] flex items-start justify-between ${
          isWide ? 'px-3' : 'px-1.5'
        }`}
      >
        {Array.from({ length: count }).map((_, idx) => (
          <BlossomCluster
            key={idx}
            size={idx % 2 === 1 ? bloomSize - 2 : bloomSize}
            flip={idx % 2 === 1}
            offsetY={idx % 2 === 1 ? 2 : 0}
          />
        ))}
      </div>
    </div>
  );
};

const AutumnCapGraphic: React.FC<{ variant: SnowCapVariant; className?: string }> = ({
  variant,
  className = '',
}) => {
  const isCompact = variant === 'compact';
  const isWide = variant === 'wide';
  const leafSize = isCompact ? 15 : 19;
  const count = isWide ? 6 : isCompact ? 2 : 3;

  return (
    <div className={`no-print pointer-events-none select-none relative w-full ${className}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 240 16"
        preserveAspectRatio="none"
        className="block w-full h-[11px]"
        style={{ filter: 'drop-shadow(0 1px 1.5px rgba(64, 34, 16, 0.22))' }}
      >
        <path
          d="M4,8 C44,12 84,3 120,8 C156,12 196,4 236,8"
          fill="none"
          stroke="#8C5230"
          strokeWidth="1.9"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
        />
      </svg>
      <div
        className={`absolute inset-x-1 -top-[4px] flex items-start justify-between ${
          isWide ? 'px-3' : 'px-1.5'
        }`}
      >
        {Array.from({ length: count }).map((_, idx) => (
          <AutumnLeafCluster
            key={idx}
            size={idx % 2 === 1 ? leafSize - 2 : leafSize}
            flip={idx % 2 === 1}
            tone={(idx % 3) as 0 | 1 | 2}
          />
        ))}
      </div>
    </div>
  );
};

const CelebrationCapGraphic: React.FC<{ variant: SnowCapVariant; className?: string }> = ({
  variant,
  className = '',
}) => {
  const isCompact = variant === 'compact';
  const isWide = variant === 'wide';
  const colors = ['#F4C95D', '#FFF6DC', '#47B881', '#679CE6', '#F4C95D', '#E88FA3', '#F4C95D'];
  const count = isWide ? 7 : isCompact ? 3 : 4;

  return (
    <div className={`no-print pointer-events-none select-none relative w-full ${className}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 240 14"
        preserveAspectRatio="none"
        className="block w-full h-[10px]"
      >
        <path
          d="M2,4 Q40,12 80,4 Q120,12 160,4 Q200,12 238,4"
          fill="none"
          stroke="#B58E3E"
          strokeWidth="1.35"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
        />
      </svg>
      <div
        className={`absolute inset-x-1 top-[2px] flex items-start justify-around ${
          isWide ? 'px-3' : 'px-1'
        }`}
      >
        {Array.from({ length: count }).map((_, idx) => (
          <FestiveDrop
            key={idx}
            color={colors[idx % colors.length]}
            isStar={idx % 2 === 0}
            dropH={isCompact ? 5 : idx % 2 === 0 ? 8 : 6}
          />
        ))}
      </div>
    </div>
  );
};

/**
 * Hand-crafted multi-layered seasonal cap overlay sitting along the top rim
 * of buttons and Liquid Glass navigation docks.
 */
export const SnowCapGraphic: React.FC<SnowCapGraphicProps> = ({
  variant = 'button',
  style = 'snow',
  className = '',
}) => {
  if (style === 'spring') {
    return <SpringCapGraphic variant={variant} className={className} />;
  }
  if (style === 'autumn') {
    return <AutumnCapGraphic variant={variant} className={className} />;
  }
  if (style === 'celebration') {
    return <CelebrationCapGraphic variant={variant} className={className} />;
  }

  if (variant === 'wide') {
    return (
      <>
        {/* Desktop/Tablet wide snowdrift eave (naturally proportioned on wide nav docks) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 720 44"
          preserveAspectRatio="none"
          className={`no-print pointer-events-none select-none hidden sm:block w-full h-[20px] ${className}`}
          style={{ filter: 'drop-shadow(0 1.5px 2.5px rgba(20, 42, 74, 0.24))' }}
        >
          <path
            d="M12,13 C24,20 26,29 29,34 C32,27 35,20 46,19 C56,19 60,29 63,39 C66,28 70,20 82,18 C95,16 102,25 106,30 C110,23 118,17 136,16 C152,16 158,27 162,38 C166,27 171,19 184,18 C196,17 204,24 208,29 C212,22 222,16 244,16 C262,16 268,26 272,34 C276,25 282,18 296,17 C312,17 318,28 322,42 C326,28 331,19 346,18 C362,17 372,25 376,31 C381,22 390,16 410,16 C428,16 434,26 438,37 C442,26 449,18 466,18 C482,18 488,26 492,32 C497,24 506,17 526,16 C546,16 553,27 557,39 C561,27 568,18 584,18 C598,18 606,25 610,30 C615,22 626,17 646,17 C662,17 668,27 672,36 C676,26 684,19 708,13 Z"
            fill="#BBD4EC"
            fillOpacity="0.94"
          />
          <path
            d="M10,12 C28,17 44,16 62,28 C67,18 82,15 104,22 C114,15 138,14 160,26 C168,16 190,14 210,20 C226,14 252,14 270,24 C282,15 304,14 321,30 C330,16 354,14 376,22 C390,14 418,14 437,26 C448,15 474,14 494,22 C510,14 538,14 556,28 C568,16 594,14 612,21 C630,14 654,14 671,26 C682,17 696,15 710,12 Z"
            fill="#E2EFFB"
            fillOpacity="0.97"
          />
          <path
            d="M14,13 C6,13 4,7 14,5 C28,2 48,4 66,6 C88,8 104,2 132,3 C160,4 176,7 204,5 C232,3 256,2 282,6 C306,9 326,2 356,3 C386,4 406,7 434,5 C462,3 488,2 516,6 C542,9 564,2 594,3 C622,4 644,7 668,5 C688,3 704,4 710,8 C714,11 710,14 698,14 C676,15 654,13 630,15 C604,17 580,14 552,16 C524,18 498,14 470,16 C442,18 416,14 388,16 C360,18 334,14 306,16 C278,18 250,14 222,16 C194,18 168,14 140,16 C112,18 86,14 58,16 C38,17 22,14 14,13 Z"
            fill="#FFFFFF"
            stroke="#D2E4F5"
            strokeWidth="0.75"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        {/* Mobile narrow nav dock fallback */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 46"
          preserveAspectRatio="none"
          className={`no-print pointer-events-none select-none block sm:hidden w-full h-[19px] ${className}`}
          style={{ filter: 'drop-shadow(0 1.5px 2.5px rgba(20, 42, 74, 0.24))' }}
        >
          <path
            d="M11,14 C19,19 21,26 23,32 C26,25 28,19 34,20 C39,21 41,31 44,38 C47,30 50,21 58,20 C67,19 72,27 76,31 C80,24 85,20 92,22 C96,23 99,34 102,43 C106,33 109,22 117,20 C124,19 128,28 131,34 C135,26 140,19 149,19 C158,19 162,29 166,38 C170,29 174,21 182,21 C188,21 191,29 194,35 C197,27 201,19 209,14 Z"
            fill="#B9D3EC"
            fillOpacity="0.94"
          />
          <path
            d="M10,13 C22,19 32,18 44,28 C49,20 62,17 76,24 C84,18 96,18 102,32 C108,20 122,17 131,25 C140,17 156,17 166,28 C174,19 186,18 194,25 C200,19 206,16 210,13 Z"
            fill="#E2EFFB"
            fillOpacity="0.97"
          />
          <path
            d="M14,15 C5,15 3,8 12,5 C24,2 38,5 52,4 C68,2 82,6 98,5 C114,3 128,1 146,4 C164,7 178,2 196,4 C208,5 215,9 212,13 C209,16 200,16 190,15 C174,14 158,18 140,16 C122,14 104,18 86,16 C68,14 52,18 34,16 C24,15 18,15 14,15 Z"
            fill="#FFFFFF"
            stroke="#D2E4F5"
            strokeWidth="0.75"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
      </>
    );
  }

  if (variant === 'compact') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 220 34"
        preserveAspectRatio="none"
        className={`no-print pointer-events-none select-none block w-full h-[15px] ${className}`}
        style={{ filter: 'drop-shadow(0 1px 2px rgba(20, 42, 74, 0.24))' }}
      >
        <path
          d="M10,11 C22,16 26,24 30,29 C34,23 38,16 52,15 C68,14 74,23 78,31 C82,22 88,15 104,15 C118,15 124,22 128,26 C133,19 144,14 162,15 C176,15 182,23 186,29 C190,21 198,15 210,11 Z"
          fill="#BBD4EC"
          fillOpacity="0.94"
        />
        <path
          d="M8,10 C22,15 36,14 50,17 C64,14 78,22 92,15 C110,13 128,19 144,14 C162,13 178,21 192,14 C200,13 208,12 212,10 Z"
          fill="#E2EFFB"
          fillOpacity="0.97"
        />
        <path
          d="M12,12 C4,12 3,6 12,4 C28,1 46,4 66,5 C88,6 106,1 132,3 C156,5 178,2 204,5 C214,6 215,12 206,12 C186,14 166,11 142,13 C118,15 96,11 72,13 C48,15 28,12 12,12 Z"
          fill="#FFFFFF"
          stroke="#D2E4F5"
          strokeWidth="0.75"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Default: 'button' snowdrift & hanging icicles
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 46"
      preserveAspectRatio="none"
      className={`no-print pointer-events-none select-none block w-full h-[21px] ${className}`}
      style={{ filter: 'drop-shadow(0 1.5px 2.5px rgba(20, 42, 74, 0.25))' }}
    >
      <path
        d="M11,14 C19,19 21,26 23,32 C26,25 28,19 34,20 C39,21 41,31 44,38 C47,30 50,21 58,20 C67,19 72,27 76,31 C80,24 85,20 92,22 C96,23 99,34 102,43 C106,33 109,22 117,20 C124,19 128,28 131,34 C135,26 140,19 149,19 C158,19 162,29 166,38 C170,29 174,21 182,21 C188,21 191,29 194,35 C197,27 201,19 209,14 Z"
        fill="#B9D3EC"
        fillOpacity="0.94"
      />
      <path
        d="M10,13 C22,19 32,18 44,28 C49,20 62,17 76,24 C84,18 96,18 102,32 C108,20 122,17 131,25 C140,17 156,17 166,28 C174,19 186,18 194,25 C200,19 206,16 210,13 Z"
        fill="#E2EFFB"
        fillOpacity="0.97"
      />
      <path
        d="M14,15 C5,15 3,8 12,5 C24,2 38,5 52,4 C68,2 82,6 98,5 C114,3 128,1 146,4 C164,7 178,2 196,4 C208,5 215,9 212,13 C209,16 200,16 190,15 C174,14 158,18 140,16 C122,14 104,18 86,16 C68,14 52,18 34,16 C24,15 18,15 14,15 Z"
        fill="#FFFFFF"
        stroke="#D2E4F5"
        strokeWidth="0.75"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
};

interface SnowCapWrapProps {
  children: React.ReactNode;
  variant?: SnowCapVariant;
  enabled?: boolean;
  styleOverride?: EffectiveCapStyle;
  className?: string;
  capClassName?: string;
}

/**
 * Wraps any button or pill container (including overflow-hidden Liquid Glass buttons)
 * so the seasonal cap sits seamlessly across the top edge without clipping
 * and without blocking clicks.
 */
export const SnowCapWrap: React.FC<SnowCapWrapProps> = ({
  children,
  variant = 'button',
  enabled,
  styleOverride,
  className = 'relative inline-flex',
  capClassName = '',
}) => {
  const ctx = useContext(SnowCapsContext);
  const active = enabled ?? ctx.enabled;
  const effectiveStyle = styleOverride ?? ctx.style;

  return (
    <div className={`group ${className}`}>
      {children}
      {active && (
        <span
          aria-hidden="true"
          className={`no-print pointer-events-none select-none absolute -top-[6px] left-[2px] right-[2px] z-20 transition-transform duration-150 group-hover:-translate-y-px ${capClassName}`}
        >
          <SnowCapGraphic variant={variant} style={effectiveStyle} />
        </span>
      )}
    </div>
  );
};
