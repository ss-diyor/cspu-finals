import React, { useEffect, useState } from 'react';

export type BrandLogoMode = 'once' | 'loop' | 'static';

interface BrandLogoProps {
  mode?: BrandLogoMode;
  className?: string;
  replayKey?: number;
  title?: string;
}

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Official CSPU Finals vector logo with 3-beat entrance animation:
 * 1. Navy square opens cleanly from the center
 * 2. Bars draw smoothly left to right from longest (top) to shortest (bottom)
 * 3. Bottom bar draws in crisp white and pops up into its signature #C9D6E8 accent
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  mode = 'once',
  className = 'w-9 h-9',
  replayKey = 0,
  title,
}) => {
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const effectiveMode: BrandLogoMode = reducedMotion ? 'static' : mode;

  if (effectiveMode === 'static') {
    return (
      <svg
        aria-hidden={title ? undefined : true}
        role={title ? 'img' : undefined}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
      >
        {title && <title>{title}</title>}
        <rect width="64" height="64" rx="12" fill="var(--accent, #1D3557)" />
        <rect x="14" y="16" width="36" height="6" rx="2" fill="#F6F5F0" />
        <rect x="14" y="29" width="26" height="6" rx="2" fill="#F6F5F0" />
        <rect x="14" y="42" width="18" height="6" rx="2" fill="#C9D6E8" />
      </svg>
    );
  }

  if (effectiveMode === 'loop') {
    const dur = '3.20s';
    return (
      <svg
        key={`loop-${replayKey}`}
        aria-hidden={title ? undefined : true}
        role={title ? 'img' : undefined}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
      >
        {title && <title>{title}</title>}
        <g transform="translate(32 32)">
          <g>
            <animate
              attributeName="opacity"
              values="1; 1; 0; 0"
              keyTimes="0; 0.8875; 0.9813; 1"
              calcMode="spline"
              keySplines="0 0 1 1; 0.55 0 1 1; 0 0 1 1"
              dur={dur}
              repeatCount="indefinite"
            />
            <animateTransform
              attributeName="transform"
              type="scale"
              values="1; 1; 0.88; 0.88"
              keyTimes="0; 0.8875; 0.9813; 1"
              calcMode="spline"
              keySplines="0 0 1 1; 0.37 0 0.63 1; 0 0 1 1"
              dur={dur}
              repeatCount="indefinite"
            />

            {/* 1. Square opens from center */}
            <g>
              <animate
                attributeName="opacity"
                values="0; 1; 1"
                keyTimes="0; 0.025; 1"
                dur={dur}
                repeatCount="indefinite"
              />
              <animateTransform
                attributeName="transform"
                type="scale"
                values="0; 1.045; 1; 1"
                keyTimes="0; 0.106; 0.150; 1"
                calcMode="spline"
                keySplines="0.22 0.85 0.36 1; 0.37 0 0.63 1; 0 0 1 1"
                dur={dur}
                repeatCount="indefinite"
              />
              <rect x="-32" y="-32" width="64" height="64" rx="12" fill="var(--accent, #1D3557)" />
            </g>

            {/* 2a. Top (longest) bar draws smoothly left to right */}
            <rect x="-18" y="-16" width="0" height="6" rx="2" fill="#F6F5F0">
              <animate
                attributeName="opacity"
                values="0; 0; 1; 1"
                keyTimes="0; 0.1125; 0.125; 1"
                dur={dur}
                repeatCount="indefinite"
              />
              <animate
                attributeName="width"
                values="0; 0; 36; 36"
                keyTimes="0; 0.1125; 0.2438; 1"
                calcMode="spline"
                keySplines="0 0 1 1; 0.16 1 0.3 1; 0 0 1 1"
                dur={dur}
                repeatCount="indefinite"
              />
            </rect>

            {/* 2b. Middle bar draws smoothly left to right */}
            <rect x="-18" y="-3" width="0" height="6" rx="2" fill="#F6F5F0">
              <animate
                attributeName="opacity"
                values="0; 0; 1; 1"
                keyTimes="0; 0.175; 0.1875; 1"
                dur={dur}
                repeatCount="indefinite"
              />
              <animate
                attributeName="width"
                values="0; 0; 26; 26"
                keyTimes="0; 0.175; 0.2938; 1"
                calcMode="spline"
                keySplines="0 0 1 1; 0.16 1 0.3 1; 0 0 1 1"
                dur={dur}
                repeatCount="indefinite"
              />
            </rect>

            {/* 2c + 3. Bottom (shortest) bar draws white then pops up into #C9D6E8 */}
            <g transform="translate(-9 13)">
              <g>
                <animateTransform
                  attributeName="transform"
                  type="translate"
                  values="0 0; 0 0; 0 0.35; 0 -1.35; 0 0.25; 0 0; 0 0"
                  keyTimes="0; 0.3625; 0.3813; 0.425; 0.4688; 0.5125; 1"
                  calcMode="spline"
                  keySplines="0 0 1 1; 0.37 0 0.63 1; 0.22 1 0.36 1; 0.37 0 0.63 1; 0.37 0 0.63 1; 0 0 1 1"
                  dur={dur}
                  repeatCount="indefinite"
                />
                <g>
                  <animateTransform
                    attributeName="transform"
                    type="scale"
                    values="1; 1; 0.92; 1.20; 0.96; 1; 1"
                    keyTimes="0; 0.3625; 0.3813; 0.425; 0.4688; 0.5125; 1"
                    calcMode="spline"
                    keySplines="0 0 1 1; 0.37 0 0.63 1; 0.22 1 0.36 1; 0.37 0 0.63 1; 0.37 0 0.63 1; 0 0 1 1"
                    dur={dur}
                    repeatCount="indefinite"
                  />
                  <rect x="-9" y="-3" width="0" height="6" rx="2" fill="#FFFFFF">
                    <animate
                      attributeName="opacity"
                      values="0; 0; 1; 1"
                      keyTimes="0; 0.2375; 0.25; 1"
                      dur={dur}
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="width"
                      values="0; 0; 18; 18"
                      keyTimes="0; 0.2375; 0.3438; 1"
                      calcMode="spline"
                      keySplines="0 0 1 1; 0.16 1 0.3 1; 0 0 1 1"
                      dur={dur}
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="fill"
                      values="#FFFFFF; #FFFFFF; #C9D6E8; #C9D6E8"
                      keyTimes="0; 0.3813; 0.425; 1"
                      calcMode="spline"
                      keySplines="0 0 1 1; 0.22 1 0.36 1; 0 0 1 1"
                      dur={dur}
                      repeatCount="indefinite"
                    />
                  </rect>
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    );
  }

  // mode === 'once'
  return (
    <svg
      key={`once-${replayKey}`}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
    >
      {title && <title>{title}</title>}

      {/* 1. Square opens cleanly from the center */}
      <g transform="translate(32 32)">
        <g opacity="0">
          <animate
            attributeName="opacity"
            values="0; 1"
            keyTimes="0; 1"
            begin="0s"
            dur="0.08s"
            fill="freeze"
          />
          <animateTransform
            attributeName="transform"
            type="scale"
            values="0; 1.045; 1"
            keyTimes="0; 0.71; 1"
            calcMode="spline"
            keySplines="0.22 0.85 0.36 1; 0.37 0 0.63 1"
            begin="0s"
            dur="0.48s"
            fill="freeze"
          />
          <rect x="-32" y="-32" width="64" height="64" rx="12" fill="var(--accent, #1D3557)" />
        </g>
      </g>

      {/* 2a. Top (longest) bar draws smoothly left to right */}
      <rect x="14" y="16" width="0" height="6" rx="2" fill="#F6F5F0" opacity="0">
        <animate
          attributeName="opacity"
          values="0; 1"
          keyTimes="0; 1"
          begin="0.36s"
          dur="0.04s"
          fill="freeze"
        />
        <animate
          attributeName="width"
          values="0; 36"
          keyTimes="0; 1"
          calcMode="spline"
          keySplines="0.16 1 0.3 1"
          begin="0.36s"
          dur="0.42s"
          fill="freeze"
        />
      </rect>

      {/* 2b. Middle bar draws smoothly left to right */}
      <rect x="14" y="29" width="0" height="6" rx="2" fill="#F6F5F0" opacity="0">
        <animate
          attributeName="opacity"
          values="0; 1"
          keyTimes="0; 1"
          begin="0.56s"
          dur="0.04s"
          fill="freeze"
        />
        <animate
          attributeName="width"
          values="0; 26"
          keyTimes="0; 1"
          calcMode="spline"
          keySplines="0.16 1 0.3 1"
          begin="0.56s"
          dur="0.38s"
          fill="freeze"
        />
      </rect>

      {/* 2c + 3. Bottom (shortest) bar draws white then pops up into #C9D6E8 */}
      <g transform="translate(23 45)">
        <g>
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 0; 0 0.35; 0 -1.35; 0 0.25; 0 0"
            keyTimes="0; 0.125; 0.417; 0.708; 1"
            calcMode="spline"
            keySplines="0.37 0 0.63 1; 0.22 1 0.36 1; 0.37 0 0.63 1; 0.37 0 0.63 1"
            begin="1.16s"
            dur="0.48s"
            fill="freeze"
          />
          <g>
            <animateTransform
              attributeName="transform"
              type="scale"
              values="1; 0.92; 1.20; 0.96; 1"
              keyTimes="0; 0.125; 0.417; 0.708; 1"
              calcMode="spline"
              keySplines="0.37 0 0.63 1; 0.22 1 0.36 1; 0.37 0 0.63 1; 0.37 0 0.63 1"
              begin="1.16s"
              dur="0.48s"
              fill="freeze"
            />
            <rect x="-9" y="-3" width="0" height="6" rx="2" fill="#FFFFFF" opacity="0">
              <animate
                attributeName="opacity"
                values="0; 1"
                keyTimes="0; 1"
                begin="0.76s"
                dur="0.04s"
                fill="freeze"
              />
              <animate
                attributeName="width"
                values="0; 18"
                keyTimes="0; 1"
                calcMode="spline"
                keySplines="0.16 1 0.3 1"
                begin="0.76s"
                dur="0.34s"
                fill="freeze"
              />
              <animate
                attributeName="fill"
                values="#FFFFFF; #C9D6E8"
                keyTimes="0; 1"
                calcMode="spline"
                keySplines="0.22 1 0.36 1"
                begin="1.22s"
                dur="0.14s"
                fill="freeze"
              />
            </rect>
          </g>
        </g>
      </g>
    </svg>
  );
};
