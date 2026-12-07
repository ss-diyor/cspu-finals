import React, { createContext, useContext } from 'react';

const SnowCapsContext = createContext<boolean>(false);

export const SnowCapsProvider: React.FC<{
  enabled: boolean;
  children: React.ReactNode;
}> = ({ enabled, children }) => (
  <SnowCapsContext.Provider value={enabled}>{children}</SnowCapsContext.Provider>
);

export function useSnowCapsEnabled(): boolean {
  return useContext(SnowCapsContext);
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
  className?: string;
}

/**
 * Hand-crafted multi-layered SVG snow pillow & translucent icy icicles overlay
 * modeled after natural snowdrifts with bright white top snow, cool glacial
 * shadow underside, and tapered icicles draping gently below the button top rim.
 */
export const SnowCapGraphic: React.FC<SnowCapGraphicProps> = ({
  variant = 'button',
  className = '',
}) => {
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
          {/* Cool glacial icicle back layer */}
          <path
            d="M12,13 C24,20 26,29 29,34 C32,27 35,20 46,19 C56,19 60,29 63,39 C66,28 70,20 82,18 C95,16 102,25 106,30 C110,23 118,17 136,16 C152,16 158,27 162,38 C166,27 171,19 184,18 C196,17 204,24 208,29 C212,22 222,16 244,16 C262,16 268,26 272,34 C276,25 282,18 296,17 C312,17 318,28 322,42 C326,28 331,19 346,18 C362,17 372,25 376,31 C381,22 390,16 410,16 C428,16 434,26 438,37 C442,26 449,18 466,18 C482,18 488,26 492,32 C497,24 506,17 526,16 C546,16 553,27 557,39 C561,27 568,18 584,18 C598,18 606,25 610,30 C615,22 626,17 646,17 C662,17 668,27 672,36 C676,26 684,19 708,13 Z"
            fill="#BBD4EC"
            fillOpacity="0.94"
          />
          {/* Mid icy highlight sheath */}
          <path
            d="M10,12 C28,17 44,16 62,28 C67,18 82,15 104,22 C114,15 138,14 160,26 C168,16 190,14 210,20 C226,14 252,14 270,24 C282,15 304,14 321,30 C330,16 354,14 376,22 C390,14 418,14 437,26 C448,15 474,14 494,22 C510,14 538,14 556,28 C568,16 594,14 612,21 C630,14 654,14 671,26 C682,17 696,15 710,12 Z"
            fill="#E2EFFB"
            fillOpacity="0.97"
          />
          {/* Bright sculpted pure-white snow drift cap */}
          <path
            d="M14,13 C6,13 4,7 14,5 C28,2 48,4 66,6 C88,8 104,2 132,3 C160,4 176,7 204,5 C232,3 256,2 282,6 C306,9 326,2 356,3 C386,4 406,7 434,5 C462,3 488,2 516,6 C542,9 564,2 594,3 C622,4 644,7 668,5 C688,3 704,4 710,8 C714,11 710,14 698,14 C676,15 654,13 630,15 C604,17 580,14 552,16 C524,18 498,14 470,16 C442,18 416,14 388,16 C360,18 334,14 306,16 C278,18 250,14 222,16 C194,18 168,14 140,16 C112,18 86,14 58,16 C38,17 22,14 14,13 Z"
            fill="#FFFFFF"
            stroke="#D2E4F5"
            strokeWidth="0.75"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        {/* Mobile narrow nav dock fallback (keeps icicles crisp and unsqueezed) */}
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

  // Default: 'button' — faithful match to the snowdrift & hanging icicles silhouette
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 46"
      preserveAspectRatio="none"
      className={`no-print pointer-events-none select-none block w-full h-[21px] ${className}`}
      style={{ filter: 'drop-shadow(0 1.5px 2.5px rgba(20, 42, 74, 0.25))' }}
    >
      {/* Translucent cool-ice icicle body */}
      <path
        d="M11,14 C19,19 21,26 23,32 C26,25 28,19 34,20 C39,21 41,31 44,38 C47,30 50,21 58,20 C67,19 72,27 76,31 C80,24 85,20 92,22 C96,23 99,34 102,43 C106,33 109,22 117,20 C124,19 128,28 131,34 C135,26 140,19 149,19 C158,19 162,29 166,38 C170,29 174,21 182,21 C188,21 191,29 194,35 C197,27 201,19 209,14 Z"
        fill="#B9D3EC"
        fillOpacity="0.94"
      />
      {/* Brighter frost-blue upper icicle transition */}
      <path
        d="M10,13 C22,19 32,18 44,28 C49,20 62,17 76,24 C84,18 96,18 102,32 C108,20 122,17 131,25 C140,17 156,17 166,28 C174,19 186,18 194,25 C200,19 206,16 210,13 Z"
        fill="#E2EFFB"
        fillOpacity="0.97"
      />
      {/* Pure white snow drift cap crowning the top edge */}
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
  className?: string;
  capClassName?: string;
}

/**
 * Wraps any button or pill container (including overflow-hidden Liquid Glass buttons)
 * so the snow drift & icicles sit seamlessly across the top edge without clipping
 * and without blocking clicks.
 */
export const SnowCapWrap: React.FC<SnowCapWrapProps> = ({
  children,
  variant = 'button',
  enabled,
  className = 'relative inline-flex',
  capClassName = '',
}) => {
  const ctxEnabled = useSnowCapsEnabled();
  const active = enabled ?? ctxEnabled;

  return (
    <div className={`group ${className}`}>
      {children}
      {active && (
        <span
          aria-hidden="true"
          className={`no-print pointer-events-none select-none absolute -top-[6px] left-[2px] right-[2px] z-20 transition-transform duration-150 group-hover:-translate-y-px ${capClassName}`}
        >
          <SnowCapGraphic variant={variant} />
        </span>
      )}
    </div>
  );
};
