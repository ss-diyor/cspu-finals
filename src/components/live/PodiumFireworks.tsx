import React, { useEffect, useRef } from 'react';

interface PodiumFireworksProps {
  /** 'calm' during lower-rank/bronze/silver reveal; 'festive' continuously once #1 Champion is revealed */
  intensity: 'calm' | 'festive';
  /** Increment to launch an immediate multi-color celebratory salvo (Champion reveal / Congratulate click) */
  salvoTrigger: number;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  secondaryColor: string;
  trail: Array<{ x: number; y: number }>;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  decay: number;
  twinkle: boolean;
  trail: Array<{ x: number; y: number }>;
}

const FIREWORK_COLORS = [
  '#F5B21B', // Champion gold
  '#FF595E', // Festive coral-red
  '#4CC9F0', // Bright sky cyan
  '#2EC4B6', // Emerald mint
  '#A78BFA', // Luminous violet
  '#FF9F1C', // Warm amber
  '#F472B6', // Blossom pink
  '#FFFFFF', // Crisp star white
];

function pickColor(exclude?: string): string {
  const pool = exclude ? FIREWORK_COLORS.filter((c) => c !== exclude) : FIREWORK_COLORS;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Continuous multi-color Canvas 2D fireworks rendered cleanly behind the 3D podium pillars.
 * Pure flat geometric particles and crisp trails (zero gradients), 60fps, visibility-aware.
 */
export const PodiumFireworks: React.FC<PodiumFireworksProps> = ({
  intensity,
  salvoTrigger,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;
  const launchSalvoRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (salvoTrigger > 0) {
      launchSalvoRef.current?.();
    }
  }, [salvoTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTime = performance.now();
    let nextLaunchIn = 0.25;

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const explode = (x: number, y: number, primary: string, secondary: string) => {
      const pattern = Math.random();
      const count = pattern < 0.35 ? 28 : 34;

      for (let i = 0; i < count; i++) {
        const angle =
          pattern < 0.35
            ? (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.08
            : Math.random() * Math.PI * 2;
        const speed =
          pattern < 0.35
            ? 115 + Math.random() * 28
            : 55 + Math.random() * 145;
        const useSecondary = i % 3 === 0;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: useSecondary ? secondary : primary,
          size: 2.0 + Math.random() * 2.2,
          alpha: 1,
          decay: 0.52 + Math.random() * 0.36,
          twinkle: Math.random() < 0.45,
          trail: [{ x, y }],
        });
      }

      // Inner bright core ring
      for (let j = 0; j < 10; j++) {
        const a = (Math.PI * 2 * j) / 10;
        const spd = 32 + Math.random() * 26;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: '#FFFFFF',
          size: 1.8,
          alpha: 0.95,
          decay: 0.85 + Math.random() * 0.3,
          twinkle: false,
          trail: [{ x, y }],
        });
      }
    };

    const launchRocket = (preferredZone?: number) => {
      if (width < 40 || height < 40) return;
      // Favor left & right sky zones around the pillars plus upper center sky
      const zone = preferredZone ?? Math.floor(Math.random() * 4);
      const startX =
        zone === 0
          ? width * (0.08 + Math.random() * 0.16)
          : zone === 1
            ? width * (0.76 + Math.random() * 0.16)
            : zone === 2
              ? width * (0.24 + Math.random() * 0.18)
              : width * (0.58 + Math.random() * 0.18);
      const targetY = height * (0.14 + Math.random() * 0.34);
      const startY = height * 0.92;
      const travelDist = Math.max(80, startY - targetY);
      const speedY = -(Math.sqrt(2 * 220 * travelDist) + 25);
      const primary = pickColor();
      const secondary = pickColor(primary);

      rockets.push({
        x: startX,
        y: startY,
        vx: (Math.random() - 0.5) * 42,
        vy: speedY,
        targetY,
        color: primary,
        secondaryColor: secondary,
        trail: [{ x: startX, y: startY }],
      });
    };

    launchSalvoRef.current = () => {
      launchRocket(0);
      window.setTimeout(() => launchRocket(1), 160);
      window.setTimeout(() => launchRocket(2), 340);
      window.setTimeout(() => launchRocket(3), 520);
    };

    const step = (now: number) => {
      rafId = window.requestAnimationFrame(step);
      if (typeof document !== 'undefined' && document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      // Continuous automatic launching
      nextLaunchIn -= dt;
      if (nextLaunchIn <= 0) {
        launchRocket();
        if (intensityRef.current === 'festive' && Math.random() < 0.35) {
          // Occasional paired dual firework for extra celebration
          launchRocket();
        }
        nextLaunchIn =
          intensityRef.current === 'festive'
            ? 0.62 + Math.random() * 0.58
            : 1.25 + Math.random() * 0.85;
      }

      // Update & draw ascending rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.vy += 220 * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 6) r.trail.shift();

        // Draw crisp comet tail
        for (let k = 1; k < r.trail.length; k++) {
          const prev = r.trail[k - 1];
          const curr = r.trail[k];
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = r.color;
          ctx.globalAlpha = (k / r.trail.length) * 0.65;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.95;
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -20) {
          explode(r.x, r.y, r.color, r.secondaryColor);
          rockets.splice(i, 1);
        }
      }

      // Update & draw burst sparks
      const drag = Math.pow(0.24, dt);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.vx *= drag;
        s.vy = s.vy * drag + 88 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.alpha -= s.decay * dt;

        if (s.alpha <= 0.02) {
          sparks.splice(i, 1);
          continue;
        }

        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > 4) s.trail.shift();

        const flicker = s.twinkle && Math.random() < 0.25 ? 0.35 : 1;
        const drawAlpha = Math.max(0, Math.min(1, s.alpha * flicker));

        if (s.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(s.trail[0].x, s.trail[0].y);
          for (let k = 1; k < s.trail.length; k++) {
            ctx.lineTo(s.trail[k].x, s.trail[k].y);
          }
          ctx.strokeStyle = s.color;
          ctx.globalAlpha = drawAlpha * 0.55;
          ctx.lineWidth = Math.max(1.2, s.size * 0.72);
          ctx.lineCap = 'round';
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * (0.55 + 0.45 * s.alpha), 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = drawAlpha;
        ctx.fill();
      }

      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      launchSalvoRef.current = null;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-[2]"
    />
  );
};
