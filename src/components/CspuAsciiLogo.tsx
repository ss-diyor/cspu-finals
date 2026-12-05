import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useTheme } from '../lib/theme';

const COLS = 66;
const ROWS = 30;

// Official Chirchik State Pedagogical University (CSPU) emblem sampled into a
// semantic ASCII grid: sun & rays ('s'), three book-mountains ('b'), Chirchik river ('r').
const CHAR_ROWS: readonly string[] = [
  "                        ,:;+;++;;;;++;+;:,                        ",
  "                   ,;++++;:,          ,:;++++;,                   ",
  "                ;+++:      ,      :   ,      :+++:                ",
  "             :++;      ,:  ;   :  ;  ,;  :   ,   ;++:             ",
  "           ;++  ,   ;   *: ;;  + ,#  *: ;;  :,  :   +*;           ",
  "         ;*;     ::  *, :#,,#  # ;# ,% ,#  ;; ,;      ;*:         ",
  "       ,*+    ::  ;+ ,#: ## #+ #;+% *# #+ +* :+   ;,    +*,       ",
  "      ;*,  ,:  ;*: ;#::%;:@++%,#**%,%**%,+%,;*  ;+  :,   ,*;      ",
  "     ++      ;+,,#*,;%++@+#@+@###%%*@*@**@;*# ;#;,+;   ,,  ++     ",
  "    *+   ,:;: ,**;+%*+%##@%@%@@%@@@@@@@#@###;##;+*: :+;     +*    ",
  "   *+  ,:   +**::##*%%#@@@@%*+;+++++;+*%@%%#%#*#;:+*;   ,:,  ++   ",
  "  ;*    ,;+*;:;#%**%@@@@#+;+*##%#####*+;;+%@%%#*##;,:+*+;, ,  *:  ",
  "  #  ,,;:, ,+##**#%@@@%;;#@@%%%%#########*;;%%%%#*#%*;:;;::,  ,#  ",
  " ++     :+***++*#@@@@*:#@@@@%%%%########%%%*:*@@%%#***+:   ,,, *; ",
  " #, ,::+++;;+*#%@@@@*;%@@@@@%%##########%%%%#:*@%%#*++**++;:,  :# ",
  ",# ,,,  ,:+*#%%%@@@#,%@@@@@%%%##########%%%%%#,#%%%##+;::::::,  # ",
  ":* ,:;++*#%%%#%%*;*#*@@@@@%*#+,,;#######%%%%%%+;%%%%#**+;:,     #:",
  ";*   ,;;;;+%###:   :*%%%%%#%#+,   ;*####%%%%%%*,%%%%#**++;;::,  *;",
  ":* ,  ,,:*#%%#*#+,   :*#++#####+,   :*####%%++#*%%%#**;::,      #,",
  " #    ,+#%%%#%%#*#+,   ,*#++#%#*#+:   ,+#**+:,,+#%%%#*+;;;;:,,  # ",
  " #:  +#%@%#%@@@@%###+,   ,+#*+#%###*:   ,+#**+:;:+#%###*+;:    :* ",
  " ;*;#%@@@@@@@@@@@@%###+,    +#*+#%%##*;    +%#**;+:+#*;:;::::  *; ",
  "  #+%@@@@%###@@@@@@@%###;,    ;##+%%#%#*  ;#@##@%+;+;+#*:,    :#  ",
  "  :#*%####%%#**%@@@@@@%##*+   ;#%*%%##*+*%@@%@@@@%+;#+:@@*:   #,  ",
  "   ;*#@@%%%%#@%**#*#@@@##*;;*%%%%@%#****########*+*###%##%%* *;   ",
  "    +**@@@@%#*#%@@%***%%%#%@%*+*****#############%@@###%%%@**;    ",
  "     ;****###%%#*#*#%%##%%@+ *@@@%#@@@%::#%@@%%%#####%#+*%+*;     ",
  "      :*;*%%*********###%@@#;;*#%@@@%##*++#***##%@@%%#%@#+*,      ",
  "        +;:,  :;*%%#***++##%%#*;,++#%#%@%#####%#+:;;+%#+*+        ",
  "                  :+*#%###**+++*#%+ *%*%%%%##++:                  "
];

const ROLE_ROWS: readonly string[] = [
  "........................ssssssssssssssssss........................",
  "...................sssssssss..........sssssssss...................",
  "................sssss......s......s...s......sssss................",
  ".............ssss......ss..s...s..s..ss..s...s...ssss.............",
  "...........sss..s...s...ss.ss..s.ss..ss.ss..ss..s...sss...........",
  ".........sss.....ss..ss.sssss..s.ss.ss.ss..ss.ss......sss.........",
  ".......sss....ss..ss.sss.ss.ss.ssss.ss.ss.ss.ss...ss....sss.......",
  "......sss..ss..sss.sssssssssssssssssssssssssss..ss..ss...sss......",
  ".....ss......ssssssssssssssssssssssssssssssss.ssssss...ss..ss.....",
  "....ss...ssss.sssssssssssssssssssssssssssssssssssss.sss.....ss....",
  "...ss..ss...sssssssssssssssssssssssssssssssssssssssss...sss..ss...",
  "..ss....ssssssssssssssssssssssssssssssssssssssssssssssssss.s..ss..",
  "..s..sssss.sssssssssssssssssssssssssssssssssssssssssssssssss..ss..",
  ".ss.....ssssssssssssssssssssssssssssssssssssssssssssssss...sss.ss.",
  ".ss.sssssssssssssssssssssssssssssssssssssssssssssssssssssssss..ss.",
  "ss.sss..sssssssssssssssssssssbbbbsssssssssssssssssssssssssssss..s.",
  "ss.sssssssssssbbbbbbsssssssbbbbbbbbssssssssssssssssssssssss.....ss",
  "ss...sssssssbbbb...bbbsssbbbbbb...bbbsssssssssssssssssssssssss..ss",
  "ss.s..sssbbbbbbbbb...bbbbbbbbbbbb...bbbbssbbbbbbssssssssss......ss",
  ".s....sbbbbbbbbbbbbb...bbbbbbbbbbbb...bbbbbbrrrbbbssssssssssss..s.",
  ".ss..bbbbbbbbbbbbbbbbb...bbbbbbbbbbbb...bbbbbbrrrbbbsssssss....ss.",
  ".ssbbbbbbbbbbbbbbbbbbbbb....bbbbbbbbbbb....bbbbbrrrbbbsssssss..ss.",
  "..sbbbbbbbbbbbbbbbbbbbbbbb....bbbbbbbbbb..bbbbbbbbrrrbbbbs....ss..",
  "..ssbbbbbbbbbbbbbbbbbbbbbbb...bbbbbbbbbbbbbbbbbbbbbrrrbbbbb...ss..",
  "...ssbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbrrrrrrrrrbbbbbbbb.ss...",
  "....ssbbbbbbbbbbbbbbbbbbbbbbbbbrrrrrrrrrrrrrrrbbbbbbbbbbbbbbss....",
  ".....ssbbbbbbbbbbbbbbbbbbbbb.rrrrrrrrrrrbbbbbbbbbbbbbbbbbbbss.....",
  "......sssrrrrrrrrbbbbbbbbbbbbrrrrrrrrrrrrrrrbbbbbbbbbbbbbsss......",
  "........ssrr..rrrrrrrrrbbbbbbbbbrrrrrrrrrrrrrrrrrbbbbbbbss........",
  "..................rrrrrrrrrrrrrrrrr.rrrrrrrrrrrr.................."
];

const RAMP = ' .,:;+*#%@';
const DECODE_GLYPHS = '.:;+*#%@';

interface Cell {
  col: number;
  row: number;
  ch: string;
  rampIdx: number;
  role: 's' | 'b' | 'r';
  distFromSun: number;
  phase: number;
}

const CELLS: Cell[] = (() => {
  const list: Cell[] = [];
  const sunCx = COLS * 0.5;
  const sunCy = ROWS * 0.48;
  for (let row = 0; row < ROWS; row++) {
    const cLine = CHAR_ROWS[row];
    const rLine = ROLE_ROWS[row];
    for (let col = 0; col < COLS; col++) {
      const ch = cLine[col] ?? ' ';
      const role = rLine[col] ?? '.';
      if (ch === ' ' || (role !== 's' && role !== 'b' && role !== 'r')) continue;
      const dx = (col - sunCx) / (COLS * 0.5);
      const dy = (row - sunCy) / (ROWS * 0.5);
      const distFromSun = Math.hypot(dx, dy);
      const rampIdx = Math.max(1, RAMP.indexOf(ch));
      list.push({
        col,
        row,
        ch,
        rampIdx,
        role,
        distFromSun,
        phase: (col * 0.37 + row * 0.61) % (Math.PI * 2),
      });
    }
  }
  return list;
})();

interface PaletteColors {
  sunBase: string;
  sunGlow: string;
  bookBase: string;
  bookSheen: string;
  riverBase: string;
  riverCrest: string;
}

const LIGHT_PALETTE: PaletteColors = {
  sunBase: '#C88E0B',
  sunGlow: '#E7AB1E',
  bookBase: '#132A5C',
  bookSheen: '#2B5199',
  riverBase: '#1982C4',
  riverCrest: '#4DB9F5',
};

const DARK_PALETTE: PaletteColors = {
  sunBase: '#F4D144',
  sunGlow: '#FFF4A8',
  bookBase: '#6697E0',
  bookSheen: '#A1C7FA',
  riverBase: '#4BC1FA',
  riverCrest: '#A6E6FF',
};

interface CspuAsciiLogoProps {
  caption: string;
}

export function CspuAsciiLogo({ caption }: CspuAsciiLogoProps) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ col: number; row: number; active: boolean }>({
    col: -99,
    row: -99,
    active: false,
  });
  const [replaySeed, setReplaySeed] = useState(0);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(min-width: 1024px)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!isDesktop) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const palette = theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

    const cellW = 6.6;
    const cellH = 8.4;
    const padX = 8;
    const padY = 6;
    const logicalW = Math.ceil(COLS * cellW + padX * 2);
    const logicalH = Math.ceil(ROWS * cellH + padY * 2);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(logicalW * dpr);
    canvas.height = Math.floor(logicalH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSpec = '700 8.5px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

    const drawFrame = (elapsedSec: number) => {
      ctx.clearRect(0, 0, logicalW, logicalH);
      ctx.font = fontSpec;

      const ptr = pointerRef.current;
      const revealWindow = reducedMotion ? 99 : elapsedSec * 1.45;
      const sheenBand = ((elapsedSec * 0.42) % 3.2) - 0.8;

      for (let i = 0; i < CELLS.length; i++) {
        const cell = CELLS[i];
        const revealDelta = revealWindow - cell.distFromSun * 0.85;
        if (revealDelta <= 0) continue;

        let glyph = cell.ch;
        let color = palette.bookBase;
        let alpha = 0.94;

        // Crisp initial decode lock-in
        if (!reducedMotion && revealDelta < 0.24) {
          const step = Math.floor((elapsedSec * 28 + i) % DECODE_GLYPHS.length);
          glyph = DECODE_GLYPHS[step];
          alpha = Math.min(0.9, revealDelta / 0.24);
        }

        if (cell.role === 's') {
          // Radial sunbeam breathing wave expanding outward from the rising sun
          const wave = Math.sin(cell.distFromSun * 5.2 - elapsedSec * 2.1);
          const bright = wave > 0.35;
          color = bright ? palette.sunGlow : palette.sunBase;
          alpha *= 0.78 + Math.max(0, wave) * 0.22;
          if (!reducedMotion && wave > 0.78 && cell.rampIdx < RAMP.length - 1) {
            glyph = RAMP[cell.rampIdx + 1];
          }
        } else if (cell.role === 'r') {
          // Downward flowing Chirchik river current shimmer
          const flow = Math.sin(cell.row * 0.65 - cell.col * 0.14 - elapsedSec * 3.4);
          const crest = flow > 0.3;
          color = crest ? palette.riverCrest : palette.riverBase;
          alpha *= 0.8 + Math.max(0, flow) * 0.2;
          if (!reducedMotion && flow > 0.72) {
            const shifted = Math.min(RAMP.length - 1, cell.rampIdx + 1);
            glyph = RAMP[shifted];
          }
        } else {
          // Dignified deep navy book-mountains with slow diagonal sheen
          const diag = cell.col / COLS + cell.row / ROWS - 0.55;
          const sheenDist = Math.abs(diag - sheenBand);
          if (!reducedMotion && sheenDist < 0.14) {
            color = palette.bookSheen;
            alpha = 1;
          } else {
            color = palette.bookBase;
            alpha *= 0.95;
          }
        }

        // Interactive cursor wave ripple across the ASCII emblem
        if (!reducedMotion && ptr.active) {
          const pdx = cell.col - ptr.col;
          const pdy = (cell.row - ptr.row) * 1.4;
          const pDist = Math.hypot(pdx, pdy);
          if (pDist < 7.5) {
            const ripple = Math.sin(pDist * 0.9 - elapsedSec * 8.5);
            if (ripple > 0.2) {
              color =
                cell.role === 's'
                  ? palette.sunGlow
                  : cell.role === 'r'
                    ? palette.riverCrest
                    : palette.bookSheen;
              alpha = 1;
              if (pDist < 4.2) {
                const idx = Math.max(1, Math.min(RAMP.length - 1, cell.rampIdx + (ripple > 0.55 ? 1 : -1)));
                glyph = RAMP[idx];
              }
            }
          }
        }

        const x = padX + (cell.col + 0.5) * cellW;
        const y = padY + (cell.row + 0.5) * cellH;
        ctx.globalAlpha = Math.max(0.12, Math.min(1, alpha));
        ctx.fillStyle = color;
        ctx.fillText(glyph, x, y);
      }

      ctx.globalAlpha = 1;
    };

    if (reducedMotion) {
      drawFrame(10);
      return;
    }

    let rafId = 0;
    const startMs = performance.now();
    let lastDrawMs = 0;

    const tick = (nowMs: number) => {
      if (document.visibilityState === 'hidden') {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      // Smooth ~30fps cadence for crisp typographic shimmer with minimal CPU usage
      if (nowMs - lastDrawMs >= 32) {
        lastDrawMs = nowMs;
        drawFrame((nowMs - startMs) / 1000);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [theme, replaySeed, isDesktop]);

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const col = ((e.clientX - rect.left) / rect.width) * COLS;
    const row = ((e.clientY - rect.top) / rect.height) * ROWS;
    pointerRef.current = { col, row, active: true };
  };

  const handlePointerLeave = () => {
    pointerRef.current = { col: -99, row: -99, active: false };
  };

  return (
    <figure className="flex flex-col items-center justify-center select-none">
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={() => setReplaySeed((n) => n + 1)}
        role="img"
        aria-label={caption}
        title={caption}
        className="w-full max-w-[448px] h-auto aspect-[452/264] cursor-pointer"
      />
      <figcaption className="mt-1.5 font-mono-tabular text-[11px] font-bold tracking-[0.22em] uppercase text-[#767D8A]">
        {caption}
      </figcaption>
    </figure>
  );
}
