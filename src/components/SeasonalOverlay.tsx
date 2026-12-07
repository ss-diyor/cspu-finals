import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../lib/theme';
import type { SeasonalDensity, SeasonalEffectMode } from '../types/quiz';
import { SnowflakeIcon } from './SnowfallOverlay';

export const SeasonalEffectIcon: React.FC<{
  mode: SeasonalEffectMode;
  className?: string;
}> = ({ mode, className = 'w-4 h-4' }) => {
  if (mode === 'snow') {
    return <SnowflakeIcon className={className} />;
  }
  const shared = {
    'aria-hidden': true as const,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
  };
  if (mode === 'spring') {
    return (
      <svg {...shared}>
        <circle cx="12" cy="12" r="2.2" />
        <path d="M12 3.5c2 0 3 2.2 2 4.5-.8 1.5-3.2 1.5-4 0-1-2.3 0-4.5 2-4.5Z" />
        <path d="M20.5 12c0 2-2.2 3-4.5 2-1.5-.8-1.5-3.2 0-4 2.3-1 4.5 0 4.5 2Z" />
        <path d="M12 20.5c-2 0-3-2.2-2-4.5.8-1.5 3.2-1.5 4 0 1 2.3 0 4.5-2 4.5Z" />
        <path d="M3.5 12c0-2 2.2-3 4.5-2 1.5.8 1.5 3.2 0 4-2.3 1-4.5 0-4.5-2Z" />
      </svg>
    );
  }
  if (mode === 'autumn') {
    return (
      <svg {...shared}>
        <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" />
        <path d="M2 21c0-3 1.8-5.4 5.1-6C9.5 14.5 12 13 13 12" />
      </svg>
    );
  }
  if (mode === 'celebration') {
    return (
      <svg {...shared}>
        <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
        <path d="M19 3v3" />
        <path d="M20.5 4.5h-3" />
        <path d="M5 18v2.5" />
        <path d="M6.25 19.25h-2.5" />
      </svg>
    );
  }
  return (
    <svg {...shared}>
      <circle cx="12" cy="12" r="8" />
      <path d="m6.4 6.4 11.2 11.2" />
    </svg>
  );
};

interface Particle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftX: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
  angle: number;
  spin: number;
  tumble: number;
  tumbleSpeed: number;
  variant: number;
  colorIdx: number;
}

const PALETTES: Record<
  Exclude<SeasonalEffectMode, 'none'>,
  { light: string[]; dark: string[] }
> = {
  snow: {
    light: ['#6C95C4', '#86AED9', '#527DB2'],
    dark: ['#F4F8FF', '#DCEBFF', '#B9D6FA'],
  },
  spring: {
    light: ['#E38CA8', '#ECABC0', '#D97798', '#F2BDD0'],
    dark: ['#F8C6D6', '#FBE0E9', '#EEA5BD', '#F4B6CB'],
  },
  autumn: {
    light: ['#C96B28', '#D8962E', '#A84A24', '#C47F27'],
    dark: ['#E59A45', '#F0BA5C', '#D87444', '#E0A44B'],
  },
  celebration: {
    light: ['#C5932E', '#1D3557', '#1F6B48', '#B87624'],
    dark: ['#F0C86B', '#8EBBF0', '#5AD49C', '#F5DA95'],
  },
};

function targetCount(
  width: number,
  mode: Exclude<SeasonalEffectMode, 'none'>,
  subtle: boolean,
  density: SeasonalDensity
): number {
  const base =
    mode === 'snow'
      ? width < 640
        ? 28
        : width < 1100
          ? 44
          : 58
      : mode === 'celebration'
        ? width < 640
          ? 20
          : width < 1100
            ? 32
            : 42
        : width < 640
          ? 18
          : width < 1100
            ? 28
            : 38;
  const densityMult = density === 'calm' ? 0.52 : density === 'festive' ? 1.55 : 1;
  const scaled = Math.max(8, Math.round(base * densityMult));
  return subtle ? Math.max(8, Math.round(scaled * 0.46)) : scaled;
}

function createParticle(
  width: number,
  height: number,
  mode: Exclude<SeasonalEffectMode, 'none'>,
  scatterY: boolean,
  subtle: boolean,
  density: SeasonalDensity
): Particle {
  const depth = Math.random();
  const densitySpeed = density === 'calm' ? 0.8 : density === 'festive' ? 1.12 : 1;
  const speedScale = (subtle ? 0.78 : 1) * densitySpeed;
  const alphaScale = subtle ? 0.68 : 1;

  if (mode === 'snow') {
    const isCrystal = Math.random() < 0.28;
    return {
      x: Math.random() * width,
      y: scatterY ? Math.random() * height : -12 - Math.random() * 24,
      size: isCrystal ? 2.5 + depth * 1.7 : 1.05 + depth * 1.65,
      speedY: (16 + depth * 28) * speedScale,
      driftX: 0,
      swayAmp: 6 + Math.random() * 14,
      swayFreq: 0.45 + Math.random() * 0.75,
      phase: Math.random() * Math.PI * 2,
      alpha: (0.28 + depth * 0.44) * alphaScale,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.7,
      tumble: 0,
      tumbleSpeed: 0,
      variant: isCrystal ? 1 : 0,
      colorIdx: Math.floor(Math.random() * 3),
    };
  }

  if (mode === 'spring') {
    return {
      x: Math.random() * width,
      y: scatterY ? Math.random() * height : -14 - Math.random() * 32,
      size: 4.2 + depth * 4.4,
      speedY: (15 + depth * 22) * speedScale,
      driftX: (6 + depth * 10) * speedScale,
      swayAmp: 14 + Math.random() * 22,
      swayFreq: 0.55 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      alpha: (0.38 + depth * 0.42) * alphaScale,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.1,
      tumble: Math.random() * Math.PI * 2,
      tumbleSpeed: 1.1 + Math.random() * 1.4,
      variant: 0,
      colorIdx: Math.floor(Math.random() * 4),
    };
  }

  if (mode === 'autumn') {
    return {
      x: Math.random() * width,
      y: scatterY ? Math.random() * height : -16 - Math.random() * 36,
      size: 5.2 + depth * 5.2,
      speedY: (18 + depth * 24) * speedScale,
      driftX: (9 + depth * 12) * speedScale,
      swayAmp: 18 + Math.random() * 26,
      swayFreq: 0.45 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
      alpha: (0.36 + depth * 0.44) * alphaScale,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.2,
      tumble: Math.random() * Math.PI * 2,
      tumbleSpeed: 0.9 + Math.random() * 1.2,
      variant: 0,
      colorIdx: Math.floor(Math.random() * 4),
    };
  }

  // celebration
  const isStar = Math.random() < 0.52;
  return {
    x: Math.random() * width,
    y: scatterY ? Math.random() * height : -12 - Math.random() * 30,
    size: isStar ? 3.2 + depth * 3.4 : 2.6 + depth * 2.8,
    speedY: (16 + depth * 24) * speedScale,
    driftX: (Math.random() - 0.5) * 8 * speedScale,
    swayAmp: 10 + Math.random() * 16,
    swayFreq: 0.7 + Math.random() * 0.8,
    phase: Math.random() * Math.PI * 2,
    alpha: (0.34 + depth * 0.48) * alphaScale,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 1.6,
    tumble: Math.random() * Math.PI * 2,
    tumbleSpeed: 1.8 + Math.random() * 1.8,
    variant: isStar ? 1 : 0,
    colorIdx: Math.floor(Math.random() * 4),
  };
}

function drawSnowCrystal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.lineWidth = Math.max(0.8, r * 0.26);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.65, r * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  tumble: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(tumble)));
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.7);
  ctx.bezierCurveTo(size * 0.65, -size * 0.65, size * 0.75, size * 0.35, 0, size * 0.85);
  ctx.bezierCurveTo(-size * 0.75, size * 0.35, -size * 0.65, -size * 0.65, 0, -size * 0.7);
  ctx.fill();
  ctx.restore();
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  tumble: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, 0.5 + 0.5 * Math.abs(Math.cos(tumble)));
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.72, -size * 0.15, 0, size);
  ctx.quadraticCurveTo(-size * 0.72, -size * 0.15, 0, -size);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.75);
  ctx.lineTo(0, size * 0.85);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.stroke();
  ctx.restore();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  tumble: number,
  isStar: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (isStar) {
    const twinkle = 0.75 + 0.25 * Math.sin(tumble);
    const r = size * twinkle;
    const inner = r * 0.32;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const dist = i % 2 === 0 ? r : inner;
      const px = Math.cos(a) * dist;
      const py = Math.sin(a) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(tumble)));
    ctx.fillRect(-size * 0.65, -size * 0.35, size * 1.3, size * 0.7);
  }
  ctx.restore();
}

interface SeasonalOverlayProps {
  effect: SeasonalEffectMode;
  density?: SeasonalDensity;
  active: boolean;
  subtle?: boolean;
}

export const SeasonalOverlay: React.FC<SeasonalOverlayProps> = ({
  effect,
  density = 'balanced',
  active,
  subtle = false,
}) => {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shouldRender = active && effect !== 'none';
  const [mounted, setMounted] = useState(shouldRender);

  useEffect(() => {
    if (shouldRender) {
      setMounted(true);
      return;
    }
    const tid = window.setTimeout(() => setMounted(false), 520);
    return () => window.clearTimeout(tid);
  }, [shouldRender]);

  useEffect(() => {
    if (!mounted || effect === 'none') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = theme === 'dark' ? PALETTES[effect].dark : PALETTES[effect].light;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let particles: Particle[] = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const desired = targetCount(width, effect, subtle, density);
      if (particles.length === 0) {
        particles = Array.from({ length: desired }, () =>
          createParticle(width, height, effect, true, subtle, density)
        );
      } else if (particles.length < desired) {
        while (particles.length < desired) {
          particles.push(createParticle(width, height, effect, true, subtle, density));
        }
      } else if (particles.length > desired) {
        particles = particles.slice(0, desired);
      }
    };

    resize();

    const renderFrame = (elapsedSec: number, dtSec: number) => {
      ctx.clearRect(0, 0, width, height);
      const themeAlphaBoost = theme === 'dark' ? 1.05 : 0.92;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (dtSec > 0) {
          p.y += p.speedY * dtSec;
          p.x += p.driftX * dtSec;
          p.angle += p.spin * dtSec;
          p.tumble += p.tumbleSpeed * dtSec;
          if (p.y > height + 20) {
            particles[i] = createParticle(width, height, effect, false, subtle, density);
            continue;
          }
        }

        const wrapW = width + 36;
        const drawX =
          (((p.x + Math.sin(elapsedSec * p.swayFreq + p.phase) * p.swayAmp) % wrapW) + wrapW) %
            wrapW -
          18;

        ctx.globalAlpha = Math.min(0.86, p.alpha * themeAlphaBoost);
        const col = palette[p.colorIdx % palette.length];
        ctx.fillStyle = col;
        ctx.strokeStyle = col;

        if (effect === 'snow') {
          if (p.variant === 1) {
            drawSnowCrystal(ctx, drawX, p.y, p.size, p.angle);
          } else {
            ctx.beginPath();
            ctx.arc(drawX, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (effect === 'spring') {
          drawPetal(ctx, drawX, p.y, p.size, p.angle, p.tumble);
        } else if (effect === 'autumn') {
          drawLeaf(ctx, drawX, p.y, p.size, p.angle, p.tumble);
        } else {
          drawSparkle(ctx, drawX, p.y, p.size, p.angle, p.tumble, p.variant === 1);
        }
      }
      ctx.globalAlpha = 1;
    };

    if (reducedMotion) {
      renderFrame(0, 0);
      window.addEventListener('resize', resize);
      return () => {
        window.removeEventListener('resize', resize);
        ctx.clearRect(0, 0, width, height);
      };
    }

    let rafId = 0;
    let lastMs = performance.now();
    let elapsedSec = 0;

    const tick = (nowMs: number) => {
      if (document.visibilityState === 'hidden') {
        lastMs = nowMs;
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      elapsedSec += dtSec;
      renderFrame(elapsedSec, dtSec);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [mounted, effect, density, theme, subtle]);

  if (!mounted || effect === 'none') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`no-print fixed inset-0 pointer-events-none z-40 transition-opacity duration-500 ${
        shouldRender ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};
