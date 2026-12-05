import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../lib/theme';

export function SnowflakeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 2v20" />
      <path d="m17 5-5 3-5-3" />
      <path d="m17 19-5-3-5 3" />
      <path d="M2 12h20" />
      <path d="m5 7 3 5-3 5" />
      <path d="m19 7-3 5 3 5" />
    </svg>
  );
}

interface Flake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
  isCrystal: boolean;
  angle: number;
  spin: number;
  colorIdx: number;
}

interface SnowfallOverlayProps {
  active: boolean;
  subtle?: boolean;
}

const DARK_COLORS = ['#F4F8FF', '#DCEBFF', '#B9D6FA'];
const LIGHT_COLORS = ['#6C95C4', '#86AED9', '#527DB2'];

function createFlake(width: number, height: number, scatterY: boolean, subtle: boolean): Flake {
  const depth = Math.random(); // 0 = far/tiny, 1 = nearer/crisper
  const isCrystal = Math.random() < 0.28;
  const radius = isCrystal ? 2.5 + depth * 1.7 : 1.05 + depth * 1.65;
  const speedScale = subtle ? 0.8 : 1;
  const alphaScale = subtle ? 0.72 : 1;

  return {
    x: Math.random() * width,
    y: scatterY ? Math.random() * height : -10 - Math.random() * 24,
    radius,
    speedY: (16 + depth * 28) * speedScale,
    swayAmp: 6 + Math.random() * 14,
    swayFreq: 0.45 + Math.random() * 0.75,
    phase: Math.random() * Math.PI * 2,
    alpha: (0.28 + depth * 0.44) * alphaScale,
    isCrystal,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.7,
    colorIdx: Math.floor(Math.random() * 3),
  };
}

function targetFlakeCount(width: number, subtle: boolean): number {
  const base = width < 640 ? 28 : width < 1100 ? 44 : 58;
  return subtle ? Math.max(12, Math.round(base * 0.48)) : base;
}

function drawCrystal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.moveTo(0, 0);
    ctx.lineTo(cos * r, sin * r);
  }
  ctx.lineWidth = Math.max(0.8, r * 0.26);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.65, r * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function SnowfallOverlay({ active, subtle = false }: SnowfallOverlayProps) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mounted, setMounted] = useState(active);

  // Keep mounted briefly during fade-out, then unmount to stop all GPU/CPU work
  useEffect(() => {
    if (active) {
      setMounted(true);
      return;
    }
    const tid = window.setTimeout(() => setMounted(false), 520);
    return () => window.clearTimeout(tid);
  }, [active]);

  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = theme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let flakes: Flake[] = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const desired = targetFlakeCount(width, subtle);
      if (flakes.length === 0) {
        flakes = Array.from({ length: desired }, () => createFlake(width, height, true, subtle));
      } else if (flakes.length < desired) {
        while (flakes.length < desired) {
          flakes.push(createFlake(width, height, true, subtle));
        }
      } else if (flakes.length > desired) {
        flakes = flakes.slice(0, desired);
      }
    };

    resize();

    const renderFrame = (elapsedSec: number, dtSec: number) => {
      ctx.clearRect(0, 0, width, height);
      const themeAlphaBoost = theme === 'dark' ? 1.05 : 0.92;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (dtSec > 0) {
          f.y += f.speedY * dtSec;
          f.angle += f.spin * dtSec;
          if (f.y > height + 12) {
            flakes[i] = createFlake(width, height, false, subtle);
            continue;
          }
        }

        const drawX =
          ((f.x + Math.sin(elapsedSec * f.swayFreq + f.phase) * f.swayAmp) % (width + 24) +
            (width + 24)) %
            (width + 24) -
          12;

        ctx.globalAlpha = Math.min(0.85, f.alpha * themeAlphaBoost);
        const col = palette[f.colorIdx % palette.length];
        ctx.fillStyle = col;
        ctx.strokeStyle = col;

        if (f.isCrystal) {
          drawCrystal(ctx, drawX, f.y, f.radius, f.angle);
        } else {
          ctx.beginPath();
          ctx.arc(drawX, f.y, f.radius, 0, Math.PI * 2);
          ctx.fill();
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
  }, [mounted, theme, subtle]);

  if (!mounted) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`no-print fixed inset-0 pointer-events-none z-40 transition-opacity duration-500 ${
        active ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
}
