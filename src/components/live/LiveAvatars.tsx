import React, { useId } from 'react';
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

const BackdropDisc: React.FC<{ bg: string; shadowY?: number }> = ({ bg, shadowY = 42.6 }) => (
  <>
    <circle cx="24" cy="24" r="24" fill={bg} />
    <path
      d="M4.5 34.5A22.5 22.5 0 0 0 43.5 34.5A24 24 0 0 1 4.5 34.5Z"
      fill="#181A1F"
      opacity="0.08"
    />
    <path
      d="M9.5 11.2A18.5 18.5 0 0 1 24.5 4.2"
      stroke="#FFFFFF"
      strokeWidth="2.2"
      strokeLinecap="round"
      fill="none"
      opacity="0.52"
    />
    <ellipse cx="24" cy={shadowY} rx="13.5" ry="3.1" fill="#181A1F" opacity="0.14" />
  </>
);

const SparkleEye: React.FC<{
  cx: number;
  cy: number;
  r?: number;
  iris?: string;
}> = ({ cx, cy, r = 2.7, iris = '#171D2E' }) => (
  <>
    <circle cx={cx} cy={cy} r={r} fill={iris} />
    <circle cx={cx - r * 0.34} cy={cy - r * 0.34} r={r * 0.38} fill="#FFFFFF" />
    <circle cx={cx + r * 0.34} cy={cy + r * 0.34} r={r * 0.19} fill="#FFFFFF" opacity="0.85" />
  </>
);

function hashIdToUnit(raw: string): number {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * 20 sculpted 2.5D cel-shaded vector character avatars with staggered eye-blink
 * and gentle living idle motion (pure flat layered SVG: zero gradients, zero emojis),
 * or an optional validated student-uploaded square photo avatar.
 */
export const LiveAvatar: React.FC<{
  avatar: number;
  avatarUrl?: string | null;
  className?: string;
  animate?: boolean;
}> = ({ avatar, avatarUrl, className = 'w-9 h-9', animate = true }) => {
  const reactId = useId();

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

  const idx =
    ((Math.floor(avatar || 0) % LIVE_AVATAR_COUNT) + LIVE_AVATAR_COUNT) % LIVE_AVATAR_COUNT;
  const u = hashIdToUnit(`${reactId}:${idx}`);
  const delaySec = -(u * 4.6);
  const blinkDurSec = 4.1 + ((u * 13) % 1.8);
  const animStyle = animate
    ? ({
        '--av-delay': `${delaySec.toFixed(2)}s`,
        '--av-blink-dur': `${blinkDurSec.toFixed(2)}s`,
      } as React.CSSProperties)
    : undefined;

  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      style={animStyle}
      className={`${className} rounded-full shrink-0 ${animate ? 'av-live-svg' : ''}`}
    >
      {/* 0: Orange Cat */}
      {idx === 0 && (
        <>
          <BackdropDisc bg="#FFE8CC" />
          <g className="av-head">
            <g className="av-ears">
              <path d="M9.5 22.5L11.8 6.5L23.5 14Z" fill="#DF8127" />
              <path d="M10.8 21L12.6 8.2L22.2 14.2Z" fill="#F59E42" />
              <path d="M13 18.5L13.8 11.2L19.4 15Z" fill="#FFC5BE" />
              <path d="M38.5 22.5L36.2 6.5L24.5 14Z" fill="#DF8127" />
              <path d="M37.2 21L35.4 8.2L25.8 14.2Z" fill="#F59E42" />
              <path d="M35 18.5L34.2 11.2L28.6 15Z" fill="#FFC5BE" />
            </g>
            <circle cx="24" cy="27.5" r="14.8" fill="#F59E42" />
            {/* 2.5D underside cel-shade & crown highlight */}
            <path
              d="M37.8 22.2A14.8 14.8 0 0 1 11.2 34.8A15.4 15.4 0 0 0 36.2 21Z"
              fill="#D9791E"
            />
            <ellipse cx="18.2" cy="17.2" rx="4.6" ry="2.1" transform="rotate(-18 18.2 17.2)" fill="#FFC886" opacity="0.7" />
            {/* Tabby forehead stripes */}
            <path d="M24 12.8V16.6M20.4 13.8L21.5 17M27.6 13.8L26.5 17" stroke="#C86A14" strokeWidth="1.9" strokeLinecap="round" />
            {/* Puffy cream muzzle + rosy cheeks */}
            <ellipse cx="13.8" cy="30.2" rx="2.7" ry="1.6" fill="#FF8C82" opacity="0.55" />
            <ellipse cx="34.2" cy="30.2" rx="2.7" ry="1.6" fill="#FF8C82" opacity="0.55" />
            <ellipse cx="20.6" cy="32.8" rx="4.4" ry="3.3" fill="#FFF3E2" />
            <ellipse cx="27.4" cy="32.8" rx="4.4" ry="3.3" fill="#FFF3E2" />
            {/* Whiskers */}
            <path d="M8.5 29.2L13.2 29.8M9 32.5L13.5 31.8M39.5 29.2L34.8 29.8M39 32.5L34.5 31.8" stroke="#B86214" strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
            {/* Cute nose & smile */}
            <path d="M21.6 29.8H26.4L24 32.6Z" fill="#E84F47" />
            <circle cx="23.2" cy="30.6" r="0.65" fill="#FFFFFF" opacity="0.85" />
            <path d="M21.2 34.2Q24 36.2 26.8 34.2" stroke="#7A3E10" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={18} cy={25.8} r={2.8} />
              <SparkleEye cx={30} cy={25.8} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 1: Puppy */}
      {idx === 1 && (
        <>
          <BackdropDisc bg="#E1EFFF" />
          <g className="av-head">
            <g className="av-ears">
              <ellipse cx="10.8" cy="26.5" rx="5.3" ry="10.4" transform="rotate(10 10.8 26.5)" fill="#7A4F2E" />
              <ellipse cx="11.5" cy="25.8" rx="3.9" ry="8.4" transform="rotate(10 11.5 25.8)" fill="#96653E" />
              <ellipse cx="37.2" cy="26.5" rx="5.3" ry="10.4" transform="rotate(-10 37.2 26.5)" fill="#7A4F2E" />
              <ellipse cx="36.5" cy="25.8" rx="3.9" ry="8.4" transform="rotate(-10 36.5 25.8)" fill="#96653E" />
            </g>
            <circle cx="24" cy="27" r="14.4" fill="#D9A76E" />
            <path
              d="M37.4 21.8A14.4 14.4 0 0 1 11.5 34.2A15 15 0 0 0 36 20.5Z"
              fill="#B9844B"
            />
            <ellipse cx="18.6" cy="17.2" rx="4.4" ry="2" transform="rotate(-16 18.6 17.2)" fill="#F3D4AA" opacity="0.7" />
            {/* Playful eye patch */}
            <ellipse cx="17.8" cy="25.4" rx="5.2" ry="4.8" transform="rotate(-12 17.8 25.4)" fill="#A36B3B" opacity="0.72" />
            {/* Sculpted muzzle + tongue */}
            <ellipse cx="24" cy="33.5" rx="7.6" ry="5.5" fill="#F6DFC2" />
            <path d="M22 36.2Q24 40.5 26 36.2Z" fill="#F06A7E" />
            <ellipse cx="24" cy="31.4" rx="4.1" ry="2.9" fill="#231D20" />
            <ellipse cx="22.8" cy="30.5" rx="1.4" ry="0.75" fill="#FFFFFF" opacity="0.75" />
            <path d="M20.2 35.2Q24 37.6 27.8 35.2" stroke="#5A3921" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <ellipse cx="14.2" cy="31" rx="2.4" ry="1.4" fill="#F28A8A" opacity="0.48" />
            <ellipse cx="33.8" cy="31" rx="2.4" ry="1.4" fill="#F28A8A" opacity="0.48" />
            <g className="av-eyes">
              <SparkleEye cx={18} cy={25.5} r={2.8} />
              <SparkleEye cx={30} cy={25.5} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 2: Panda */}
      {idx === 2 && (
        <>
          <BackdropDisc bg="#E5F7EC" />
          <g className="av-head">
            <g className="av-ears">
              <circle cx="12.8" cy="13.5" r="6" fill="#1D2238" />
              <circle cx="11.4" cy="11.6" r="1.7" fill="#464E6B" opacity="0.6" />
              <circle cx="35.2" cy="13.5" r="6" fill="#1D2238" />
              <circle cx="33.8" cy="11.6" r="1.7" fill="#464E6B" opacity="0.6" />
            </g>
            <circle cx="24" cy="27.2" r="14.8" fill="#FFFFFF" />
            <path
              d="M37.8 22A14.8 14.8 0 0 1 11.4 34.8A15.4 15.4 0 0 0 36.2 20.8Z"
              fill="#DCE3EE"
            />
            <ellipse cx="19" cy="17.2" rx="4.5" ry="2" transform="rotate(-15 19 17.2)" fill="#FFFFFF" />
            {/* Sculpted tilted panda eye patches */}
            <ellipse cx="17.6" cy="26.2" rx="4.8" ry="5.6" transform="rotate(14 17.6 26.2)" fill="#1D2238" />
            <ellipse cx="30.4" cy="26.2" rx="4.8" ry="5.6" transform="rotate(-14 30.4 26.2)" fill="#1D2238" />
            {/* Rosy blushes */}
            <ellipse cx="12.8" cy="31.4" rx="2.7" ry="1.6" fill="#F99EB5" opacity="0.62" />
            <ellipse cx="35.2" cy="31.4" rx="2.7" ry="1.6" fill="#F99EB5" opacity="0.62" />
            {/* Glossy nose + happy smile */}
            <ellipse cx="24" cy="32.2" rx="3.2" ry="2.2" fill="#1D2238" />
            <ellipse cx="23.1" cy="31.5" rx="1" ry="0.55" fill="#FFFFFF" opacity="0.7" />
            <path d="M20.8 35.4Q24 37.6 27.2 35.4" stroke="#1D2238" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <circle cx="18" cy="25.5" r="2.2" fill="#FFFFFF" />
              <circle cx="18.2" cy="25.6" r="1.15" fill="#171D2E" />
              <circle cx="17.5" cy="24.8" r="0.65" fill="#FFFFFF" />
              <circle cx="30" cy="25.5" r="2.2" fill="#FFFFFF" />
              <circle cx="29.8" cy="25.6" r="1.15" fill="#171D2E" />
              <circle cx="29.2" cy="24.8" r="0.65" fill="#FFFFFF" />
            </g>
          </g>
        </>
      )}

      {/* 3: Frog */}
      {idx === 3 && (
        <>
          <BackdropDisc bg="#FFF2D1" />
          <g className="av-head">
            {/* Protruding eye domes */}
            <circle cx="15.2" cy="16.4" r="7.2" fill="#35BA74" />
            <circle cx="32.8" cy="16.4" r="7.2" fill="#35BA74" />
            <path d="M10.5 13A5.8 5.8 0 0 1 17 10.6" stroke="#7AE8AA" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            <path d="M28.2 13A5.8 5.8 0 0 1 34.6 10.6" stroke="#7AE8AA" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            {/* Main plump face */}
            <ellipse cx="24" cy="29.2" rx="16.8" ry="13.4" fill="#35BA74" />
            <path
              d="M39.8 25.5A16.8 13.4 0 0 1 9.5 35.6A17.2 14 0 0 0 38.2 24Z"
              fill="#229459"
            />
            <ellipse cx="24" cy="36.2" rx="11.5" ry="5.5" fill="#B8F2CF" opacity="0.65" />
            {/* Eye whites + blinking pupils */}
            <circle cx="15.2" cy="16.6" r="4.5" fill="#FFFFFF" />
            <circle cx="32.8" cy="16.6" r="4.5" fill="#FFFFFF" />
            <g className="av-eyes">
              <SparkleEye cx={15.6} cy={16.8} r={2.5} />
              <SparkleEye cx={32.4} cy={16.8} r={2.5} />
            </g>
            {/* Cheeks, nostrils, wide happy smile */}
            <ellipse cx="12.2" cy="30.2" rx="3" ry="1.8" fill="#FF948D" opacity="0.62" />
            <ellipse cx="35.8" cy="30.2" rx="3" ry="1.8" fill="#FF948D" opacity="0.62" />
            <circle cx="21.8" cy="27.2" r="1" fill="#1C7A48" />
            <circle cx="26.2" cy="27.2" r="1" fill="#1C7A48" />
            <path d="M15.2 32.5Q24 38.8 32.8 32.5" stroke="#184F33" strokeWidth="2.1" fill="none" strokeLinecap="round" />
          </g>
        </>
      )}

      {/* 4: Owl */}
      {idx === 4 && (
        <>
          <BackdropDisc bg="#EDE6FF" />
          <g className="av-head">
            <g className="av-ears">
              <path d="M9.8 20.5L12 6.5L22.5 13.8Z" fill="#7353C9" />
              <path d="M11.6 19L13.2 9.4L20.8 14.2Z" fill="#A990EE" />
              <path d="M38.2 20.5L36 6.5L25.5 13.8Z" fill="#7353C9" />
              <path d="M36.4 19L34.8 9.4L27.2 14.2Z" fill="#A990EE" />
            </g>
            <circle cx="24" cy="27.2" r="15" fill="#8B6CE0" />
            <path
              d="M38 22.2A15 15 0 0 1 11.4 35A15.4 15.4 0 0 0 36.4 20.8Z"
              fill="#6849BB"
            />
            {/* Sculpted cream facial mask */}
            <circle cx="17.2" cy="25.5" r="7.5" fill="#F4F0FF" />
            <circle cx="30.8" cy="25.5" r="7.5" fill="#F4F0FF" />
            <circle cx="17.2" cy="25.5" r="6.2" fill="#FFFFFF" />
            <circle cx="30.8" cy="25.5" r="6.2" fill="#FFFFFF" />
            {/* Feather belly scallops */}
            <path d="M17.5 38Q20.5 35.8 23.5 38Q26.5 35.8 29.5 38" stroke="#C5B4F5" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            {/* Faceted 2.5D golden beak */}
            <path d="M20.6 29.8H27.4L24 36.2Z" fill="#F7B71E" />
            <path d="M24 29.8H27.4L24 36.2Z" fill="#D9900B" />
            <circle cx="22.8" cy="31.2" r="0.8" fill="#FFF3B8" />
            <g className="av-eyes">
              <SparkleEye cx={17.2} cy={25.5} r={3.5} />
              <SparkleEye cx={30.8} cy={25.5} r={3.5} />
            </g>
          </g>
        </>
      )}

      {/* 5: Red Fox */}
      {idx === 5 && (
        <>
          <BackdropDisc bg="#FFE3DA" />
          <g className="av-head">
            <g className="av-ears">
              <path d="M9 22L12.5 5.5L23 14.2Z" fill="#CC3E20" />
              <path d="M10.4 20.5L13.2 7.5L21.8 14.5Z" fill="#EE5D3B" />
              <path d="M12.5 5.5L15.4 10.6L11.2 11.4Z" fill="#2A2636" />
              <path d="M13 18.2L14 11.4L19 15Z" fill="#FFF2E6" />
              <path d="M39 22L35.5 5.5L25 14.2Z" fill="#CC3E20" />
              <path d="M37.6 20.5L34.8 7.5L26.2 14.5Z" fill="#EE5D3B" />
              <path d="M35.5 5.5L32.6 10.6L36.8 11.4Z" fill="#2A2636" />
              <path d="M35 18.2L34 11.4L29 15Z" fill="#FFF2E6" />
            </g>
            <circle cx="24" cy="27.2" r="14.8" fill="#EE5D3B" />
            <path
              d="M37.8 22.4A14.8 14.8 0 0 1 11.4 35A15.2 15.2 0 0 0 36.2 21Z"
              fill="#C83E20"
            />
            <ellipse cx="18.6" cy="17" rx="4.5" ry="2" transform="rotate(-16 18.6 17)" fill="#FF9273" opacity="0.72" />
            {/* White cheek fur crescents */}
            <path d="M9.5 29.2Q16.2 31.5 24 38.8Q14 39.2 9.5 29.2Z" fill="#FFFFFF" />
            <path d="M38.5 29.2Q31.8 31.5 24 38.8Q34 39.2 38.5 29.2Z" fill="#FFFFFF" />
            <path d="M14 36.8Q24 41.5 34 36.8Q29 41.5 24 41.5Q19 41.5 14 36.8Z" fill="#E3DDD6" />
            {/* Glossy button nose & smirk */}
            <ellipse cx="24" cy="33.8" rx="2.9" ry="2.2" fill="#1D2238" />
            <circle cx="23.1" cy="33.1" r="0.75" fill="#FFFFFF" opacity="0.8" />
            <path d="M21.2 37.2Q24 39 26.8 37.2" stroke="#5A2820" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={18} cy={25.8} r={2.8} />
              <SparkleEye cx={30} cy={25.8} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 6: Bunny */}
      {idx === 6 && (
        <>
          <BackdropDisc bg="#FFE6F0" />
          <g className="av-head">
            <g className="av-ears">
              <ellipse cx="17" cy="12.8" rx="4.8" ry="11.2" transform="rotate(-6 17 12.8)" fill="#EBDCE6" />
              <ellipse cx="16.8" cy="12.2" rx="4.3" ry="10.6" transform="rotate(-6 16.8 12.2)" fill="#FFFFFF" />
              <ellipse cx="17" cy="13.4" rx="2.1" ry="7.2" transform="rotate(-6 17 13.4)" fill="#F9A8C7" />
              <ellipse cx="31" cy="12.8" rx="4.8" ry="11.2" transform="rotate(6 31 12.8)" fill="#EBDCE6" />
              <ellipse cx="31.2" cy="12.2" rx="4.3" ry="10.6" transform="rotate(6 31.2 12.2)" fill="#FFFFFF" />
              <ellipse cx="31" cy="13.4" rx="2.1" ry="7.2" transform="rotate(6 31 13.4)" fill="#F9A8C7" />
            </g>
            <circle cx="24" cy="29.8" r="13.8" fill="#FFFFFF" />
            <path
              d="M36.8 24.8A13.8 13.8 0 0 1 12 36.8A14.4 14.4 0 0 0 35.4 23.6Z"
              fill="#EADCE6"
            />
            <ellipse cx="19" cy="20.6" rx="4" ry="1.8" transform="rotate(-14 19 20.6)" fill="#FFFFFF" />
            {/* Rosy blushes */}
            <ellipse cx="14.2" cy="31.8" rx="2.8" ry="1.7" fill="#FF9EC2" opacity="0.65" />
            <ellipse cx="33.8" cy="31.8" rx="2.8" ry="1.7" fill="#FF9EC2" opacity="0.65" />
            {/* Cute pink nose + sweet bunny smile */}
            <ellipse cx="24" cy="32.5" rx="2.4" ry="1.8" fill="#F26B9A" />
            <circle cx="23.2" cy="31.9" r="0.65" fill="#FFFFFF" opacity="0.85" />
            <path d="M21 35.2Q22.5 36.8 24 35.2Q25.5 36.8 27 35.2" stroke="#8C4866" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={18.2} cy={27.8} r={2.8} />
              <SparkleEye cx={29.8} cy={27.8} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 7: Robot */}
      {idx === 7 && (
        <>
          <BackdropDisc bg="#E4EEFF" />
          <g className="av-head">
            <g className="av-ears">
              <path d="M24 14.5V7.5" stroke="#6E88B0" strokeWidth="2.8" strokeLinecap="round" />
              <circle cx="24" cy="6.6" r="3.2" fill="#E8453C" />
              <circle cx="22.9" cy="5.5" r="1" fill="#FFB2AD" />
            </g>
            {/* Side bolts */}
            <rect x="6.5" y="23" width="3.5" height="8" rx="1.7" fill="#6B84AC" />
            <rect x="38" y="23" width="3.5" height="8" rx="1.7" fill="#6B84AC" />
            {/* Metallic 2.5D head casing */}
            <rect x="9.5" y="14.2" width="29" height="25.8" rx="7.5" fill="#8FA8CE" />
            <path d="M10 33.5H38.5V33.5C38.5 37.2 35.5 40 31.5 40H16.5C12.5 40 10 37.2 10 33.5Z" fill="#6E88B0" />
            <rect x="13" y="16" width="16" height="2.4" rx="1.2" fill="#C7D9F2" opacity="0.8" />
            {/* Recessed LED visor */}
            <rect x="12.5" y="20.5" width="23" height="11.5" rx="5.5" fill="#1C2A45" />
            <g className="av-eyes">
              <circle cx="18.6" cy="26.2" r="3.4" fill="#5CE1FF" />
              <circle cx="17.8" cy="25.2" r="1.2" fill="#FFFFFF" />
              <circle cx="29.4" cy="26.2" r="3.4" fill="#5CE1FF" />
              <circle cx="28.6" cy="25.2" r="1.2" fill="#FFFFFF" />
            </g>
            {/* LED smile bar */}
            <rect x="17" y="34.8" width="14" height="2.6" rx="1.3" fill="#1C2A45" />
            <rect x="19" y="35.4" width="3" height="1.4" rx="0.7" fill="#5CE1FF" />
            <rect x="23" y="35.4" width="2" height="1.4" rx="0.7" fill="#5CE1FF" />
            <rect x="26" y="35.4" width="3" height="1.4" rx="0.7" fill="#5CE1FF" />
          </g>
        </>
      )}

      {/* 8: Penguin */}
      {idx === 8 && (
        <>
          <BackdropDisc bg="#DCF2FF" />
          <g className="av-head">
            <ellipse cx="24" cy="27.8" rx="15.2" ry="15.6" fill="#253856" />
            <path
              d="M38.2 22.8A15.2 15.6 0 0 1 11.4 36.2A15.8 16 0 0 0 36.8 21.4Z"
              fill="#17243A"
            />
            <ellipse cx="18.6" cy="16.2" rx="4.8" ry="2" transform="rotate(-18 18.6 16.2)" fill="#4A648E" opacity="0.65" />
            {/* Sculpted snow-white face mask */}
            <ellipse cx="19" cy="29.5" rx="7.2" ry="9.8" fill="#FFFFFF" />
            <ellipse cx="29" cy="29.5" rx="7.2" ry="9.8" fill="#FFFFFF" />
            <path d="M13 35.8Q24 41.8 35 35.8Q29 40.5 24 40.5Q19 40.5 13 35.8Z" fill="#DCE5F2" />
            {/* Rosy cheeks */}
            <ellipse cx="14" cy="29.2" rx="2.5" ry="1.5" fill="#FF9EB5" opacity="0.65" />
            <ellipse cx="34" cy="29.2" rx="2.5" ry="1.5" fill="#FF9EB5" opacity="0.65" />
            {/* 2.5D faceted golden beak */}
            <path d="M18.8 29.2Q24 27.6 29.2 29.2L24 35.5Z" fill="#F8B519" />
            <path d="M24 28.4Q26.8 28.4 29.2 29.2L24 35.5Z" fill="#D98D0B" />
            <ellipse cx="22.4" cy="30.1" rx="1.6" ry="0.65" fill="#FFF0A6" />
            <g className="av-eyes">
              <SparkleEye cx={18} cy={24.2} r={2.8} />
              <SparkleEye cx={30} cy={24.2} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 9: Koala */}
      {idx === 9 && (
        <>
          <BackdropDisc bg="#E2F6EE" />
          <g className="av-head">
            <g className="av-ears">
              <circle cx="10.4" cy="22.2" r="8" fill="#82909F" />
              <circle cx="10.8" cy="21.8" r="6.8" fill="#9AA7B5" />
              <circle cx="10.8" cy="22.4" r="4.1" fill="#F5C3CE" />
              <circle cx="37.6" cy="22.2" r="8" fill="#82909F" />
              <circle cx="37.2" cy="21.8" r="6.8" fill="#9AA7B5" />
              <circle cx="37.2" cy="22.4" r="4.1" fill="#F5C3CE" />
            </g>
            <circle cx="24" cy="27.2" r="14.2" fill="#A5B2C0" />
            <path
              d="M37.2 22.2A14.2 14.2 0 0 1 11.6 34.4A14.8 14.8 0 0 0 35.8 20.8Z"
              fill="#8492A2"
            />
            <ellipse cx="18.8" cy="17.5" rx="4.4" ry="2" transform="rotate(-15 18.8 17.5)" fill="#CDD8E3" opacity="0.75" />
            {/* Rosy blushes */}
            <ellipse cx="14.4" cy="30.6" rx="2.6" ry="1.5" fill="#F69FB5" opacity="0.58" />
            <ellipse cx="33.6" cy="30.6" rx="2.6" ry="1.5" fill="#F69FB5" opacity="0.58" />
            {/* Signature sculpted koala nose */}
            <ellipse cx="24" cy="29.8" rx="4.1" ry="5.5" fill="#272E3D" />
            <ellipse cx="22.6" cy="27.6" rx="1.2" ry="2" transform="rotate(-12 22.6 27.6)" fill="#59647A" opacity="0.8" />
            <path d="M21.2 36.8Q24 38.6 26.8 36.8" stroke="#364052" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={16.8} cy={25} r={2.6} />
              <SparkleEye cx={31.2} cy={25} r={2.6} />
            </g>
          </g>
        </>
      )}

      {/* 10: Tiger */}
      {idx === 10 && (
        <>
          <BackdropDisc bg="#FFF1D1" />
          <g className="av-head">
            <g className="av-ears">
              <circle cx="12.2" cy="14.4" r="6" fill="#D47714" />
              <circle cx="12.4" cy="14" r="4.9" fill="#F59929" />
              <circle cx="12.8" cy="14.5" r="2.6" fill="#FFE4B5" />
              <circle cx="35.8" cy="14.4" r="6" fill="#D47714" />
              <circle cx="35.6" cy="14" r="4.9" fill="#F59929" />
              <circle cx="35.2" cy="14.5" r="2.6" fill="#FFE4B5" />
            </g>
            <circle cx="24" cy="27.2" r="14.8" fill="#F59929" />
            <path
              d="M37.8 22.2A14.8 14.8 0 0 1 11.4 34.8A15.2 15.2 0 0 0 36.2 21Z"
              fill="#D47714"
            />
            <ellipse cx="18.2" cy="17.2" rx="4.2" ry="1.9" transform="rotate(-18 18.2 17.2)" fill="#FFC872" opacity="0.7" />
            {/* Tiger stripes */}
            <path d="M24 12.6V18.2M19.2 14L21.2 18.8M28.8 14L26.8 18.8" stroke="#1E2235" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M9.8 26.8H14.5M10.4 30.2H14.2M33.5 26.8H38.2M33.8 30.2H37.6" stroke="#1E2235" strokeWidth="2" strokeLinecap="round" />
            {/* Sculpted cream muzzle */}
            <ellipse cx="24" cy="33.4" rx="7.6" ry="5.2" fill="#FFF6E6" />
            <path d="M21.4 30.2H26.6L24 33Z" fill="#E84E45" />
            <circle cx="23.1" cy="31" r="0.65" fill="#FFFFFF" opacity="0.85" />
            <path d="M20.8 35Q24 37.2 27.2 35" stroke="#5A3010" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={18} cy={25.2} r={2.8} />
              <SparkleEye cx={30} cy={25.2} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 11: Chick */}
      {idx === 11 && (
        <>
          <BackdropDisc bg="#E5ECFF" />
          <g className="av-head">
            <g className="av-ears">
              <path d="M23.5 14.5C20 8.5 25 6.2 25.4 6.2C26 6.2 29.6 9.6 26.2 14.5Z" fill="#F5B21B" />
              <path d="M21.5 14.8C17.8 11.2 19.6 8.4 20.4 8.6C21.2 8.8 23.6 11.5 22.8 14.8Z" fill="#FFD23F" />
            </g>
            <circle cx="24" cy="28" r="14.6" fill="#FFD23F" />
            <path
              d="M37.6 23A14.6 14.6 0 0 1 11.5 35.4A15.2 15.2 0 0 0 36 21.8Z"
              fill="#E5A80E"
            />
            <ellipse cx="18.4" cy="18.2" rx="4.6" ry="2.1" transform="rotate(-18 18.4 18.2)" fill="#FFF2A6" opacity="0.82" />
            {/* Rosy cheeks */}
            <ellipse cx="13.8" cy="30.2" rx="2.9" ry="1.9" fill="#FF8F82" opacity="0.68" />
            <ellipse cx="34.2" cy="30.2" rx="2.9" ry="1.9" fill="#FF8F82" opacity="0.68" />
            {/* 2.5D diamond beak */}
            <path d="M19.5 30.8Q24 27.6 28.5 30.8Q24 34.4 19.5 30.8Z" fill="#F26E24" />
            <path d="M19.8 31Q24 34.4 28.2 31Q24 32.4 19.8 31Z" fill="#C94E10" />
            <ellipse cx="22.8" cy="29.8" rx="1.4" ry="0.6" fill="#FFC094" />
            <g className="av-eyes">
              <SparkleEye cx={18} cy={25.8} r={2.8} />
              <SparkleEye cx={30} cy={25.8} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 12: Bear */}
      {idx === 12 && (
        <>
          <BackdropDisc bg="#FBEAE0" />
          <g className="av-head">
            <g className="av-ears">
              <circle cx="12.2" cy="14.2" r="6" fill="#734428" />
              <circle cx="12.4" cy="13.8" r="5" fill="#935E3D" />
              <circle cx="12.5" cy="14.2" r="2.8" fill="#E3C09E" />
              <circle cx="35.8" cy="14.2" r="6" fill="#734428" />
              <circle cx="35.6" cy="13.8" r="5" fill="#935E3D" />
              <circle cx="35.5" cy="14.2" r="2.8" fill="#E3C09E" />
            </g>
            <circle cx="24" cy="27.2" r="14.8" fill="#935E3D" />
            <path
              d="M37.8 22.2A14.8 14.8 0 0 1 11.4 34.8A15.2 15.2 0 0 0 36.2 21Z"
              fill="#724327"
            />
            <ellipse cx="18.6" cy="17.2" rx="4.6" ry="2" transform="rotate(-16 18.6 17.2)" fill="#BA8462" opacity="0.62" />
            {/* Sculpted snout */}
            <ellipse cx="24" cy="32.6" rx="7.8" ry="5.8" fill="#EBC9AA" />
            <path d="M17.2 34.4A7.6 5.4 0 0 0 30.8 34.4A7.8 5.8 0 0 1 17.2 34.4Z" fill="#D4AC88" />
            <ellipse cx="24" cy="30.2" rx="3.4" ry="2.4" fill="#231D20" />
            <ellipse cx="23" cy="29.4" rx="1.1" ry="0.6" fill="#FFFFFF" opacity="0.75" />
            <path d="M20.6 34.8Q24 37.2 27.4 34.8" stroke="#4D2D18" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <ellipse cx="14.2" cy="30.6" rx="2.4" ry="1.4" fill="#F29188" opacity="0.45" />
            <ellipse cx="33.8" cy="30.6" rx="2.4" ry="1.4" fill="#F29188" opacity="0.45" />
            <g className="av-eyes">
              <SparkleEye cx={18} cy={25} r={2.8} />
              <SparkleEye cx={30} cy={25} r={2.8} />
            </g>
          </g>
        </>
      )}

      {/* 13: Teal Dino */}
      {idx === 13 && (
        <>
          <BackdropDisc bg="#E7F8DF" />
          <g className="av-head">
            <g className="av-ears">
              <path d="M17.5 14L20.5 7L24 12.2L27.5 7L30.5 14Z" fill="#F5B21B" />
              <path d="M24 12.2L27.5 7L30.5 14H24Z" fill="#D68E0A" opacity="0.5" />
            </g>
            <rect x="9.8" y="13.4" width="28.4" height="26.4" rx="13.2" fill="#2BA88F" />
            <path
              d="M37.5 22.6A14.2 13.2 0 0 1 12.2 34A14.6 13.8 0 0 0 36.2 21.6Z"
              fill="#1E826E"
            />
            <ellipse cx="18.6" cy="17.8" rx="4.5" ry="2" transform="rotate(-14 18.6 17.8)" fill="#6FDAC4" opacity="0.7" />
            {/* Cute dino spots */}
            <circle cx="13.5" cy="31.5" r="1.4" fill="#1D7A67" opacity="0.45" />
            <circle cx="34.5" cy="31.5" r="1.4" fill="#1D7A67" opacity="0.45" />
            {/* Bright sclera + blinking pupils */}
            <circle cx="18" cy="24.2" r="3.9" fill="#FFFFFF" />
            <circle cx="30" cy="24.2" r="3.9" fill="#FFFFFF" />
            <g className="av-eyes">
              <SparkleEye cx={18.4} cy={24.2} r={2.3} />
              <SparkleEye cx={30.4} cy={24.2} r={2.3} />
            </g>
            {/* Wide grin + tiny white tooth */}
            <path d="M16.5 32Q24 37.2 31.5 32" stroke="#134C40" strokeWidth="2.1" fill="none" strokeLinecap="round" />
            <polygon points="27.2,33.6 29.6,32.7 28.6,35.6" fill="#FFFFFF" />
          </g>
        </>
      )}

      {/* 14: Astronaut */}
      {idx === 14 && (
        <>
          <BackdropDisc bg="#E4E2FF" />
          <g className="av-head">
            {/* Side comm pods */}
            <rect x="6.5" y="21.5" width="3.5" height="9" rx="1.7" fill="#C2CEE0" />
            <rect x="38" y="21.5" width="3.5" height="9" rx="1.7" fill="#C2CEE0" />
            {/* Porcelain helmet */}
            <circle cx="24" cy="26" r="15.8" fill="#FFFFFF" />
            <path
              d="M38.6 20.6A15.8 15.8 0 0 1 10.6 34.4A16.4 16.4 0 0 0 37.2 19.2Z"
              fill="#D4DFEE"
            />
            <ellipse cx="19" cy="14" rx="5.2" ry="2.1" transform="rotate(-14 19 14)" fill="#FFFFFF" />
            {/* Deep cosmic glass visor */}
            <rect x="11.6" y="17.2" width="24.8" height="15.4" rx="7.7" fill="#192D4D" />
            <path
              d="M15 20.2C16.8 18.8 19.2 18.5 21.8 18.8"
              stroke="#7BB2F2"
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="14.2" cy="22.8" r="1" fill="#A8CEFA" />
            <g className="av-eyes">
              <circle cx="19" cy="25" r="2.6" fill="#FFFFFF" />
              <circle cx="29" cy="25" r="2.6" fill="#FFFFFF" />
              <circle cx="18.3" cy="24.2" r="0.8" fill="#89C4FF" />
              <circle cx="28.3" cy="24.2" r="0.8" fill="#89C4FF" />
            </g>
            {/* Red space collar */}
            <rect x="14" y="37" width="20" height="4.4" rx="2.2" fill="#E8453C" />
            <rect x="14" y="39.2" width="20" height="2.2" rx="1.1" fill="#BF2E26" />
          </g>
        </>
      )}

      {/* 15: Berry Octopus */}
      {idx === 15 && (
        <>
          <BackdropDisc bg="#DCF6F4" />
          <g className="av-head">
            {/* Sculpted tentacles with suction dots */}
            <circle cx="12.5" cy="36.2" r="4.6" fill="#C93F5F" />
            <circle cx="20.2" cy="38.2" r="4.6" fill="#C93F5F" />
            <circle cx="27.8" cy="38.2" r="4.6" fill="#C93F5F" />
            <circle cx="35.5" cy="36.2" r="4.6" fill="#C93F5F" />
            <circle cx="12.5" cy="35.6" r="3.6" fill="#EA5B7B" />
            <circle cx="20.2" cy="37.6" r="3.6" fill="#EA5B7B" />
            <circle cx="27.8" cy="37.6" r="3.6" fill="#EA5B7B" />
            <circle cx="35.5" cy="35.6" r="3.6" fill="#EA5B7B" />
            {/* Plump dome head */}
            <ellipse cx="24" cy="24.2" rx="14.4" ry="13.4" fill="#EA5B7B" />
            <path
              d="M37.4 19.4A14.4 13.4 0 0 1 11.8 31.2A14.8 14 0 0 0 36 18.2Z"
              fill="#C73D5D"
            />
            <ellipse cx="18.2" cy="15.8" rx="4.8" ry="2.2" transform="rotate(-18 18.2 15.8)" fill="#FFA2B8" opacity="0.78" />
            {/* Cheeks & smile */}
            <ellipse cx="14" cy="28" rx="2.6" ry="1.6" fill="#FFB2C4" opacity="0.72" />
            <ellipse cx="34" cy="28" rx="2.6" ry="1.6" fill="#FFB2C4" opacity="0.72" />
            <path d="M20.8 29.4Q24 32.4 27.2 29.4" stroke="#6B1B30" strokeWidth="1.9" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={18.4} cy={24.2} r={2.9} />
              <SparkleEye cx={29.6} cy={24.2} r={2.9} />
            </g>
          </g>
        </>
      )}

      {/* 16: Lion */}
      {idx === 16 && (
        <>
          <BackdropDisc bg="#FFF3D6" />
          <g className="av-head">
            {/* Layered 2.5D mane */}
            <circle cx="24" cy="26.2" r="17.2" fill="#D97320" />
            <path
              d="M39.8 20.5A17.2 17.2 0 0 1 9.5 35.4A17.6 17.6 0 0 0 38.4 19.2Z"
              fill="#B25410"
            />
            <g className="av-ears">
              <circle cx="13.2" cy="14.5" r="5" fill="#D97320" />
              <circle cx="13.4" cy="14.6" r="2.6" fill="#F9CC76" />
              <circle cx="34.8" cy="14.5" r="5" fill="#D97320" />
              <circle cx="34.6" cy="14.6" r="2.6" fill="#F9CC76" />
            </g>
            {/* Sculpted face */}
            <circle cx="24" cy="27.2" r="12.4" fill="#F7BC4E" />
            <path
              d="M35.5 22.8A12.4 12.4 0 0 1 13.4 33.6A12.8 12.8 0 0 0 34.2 21.8Z"
              fill="#DD9A29"
            />
            <ellipse cx="19.2" cy="18.8" rx="3.8" ry="1.7" transform="rotate(-15 19.2 18.8)" fill="#FFE09C" opacity="0.78" />
            {/* Snout & smile */}
            <ellipse cx="21.4" cy="33" rx="3.6" ry="2.6" fill="#FFF1CF" />
            <ellipse cx="26.6" cy="33" rx="3.6" ry="2.6" fill="#FFF1CF" />
            <path d="M21.4 29.6H26.6L24 32.6Z" fill="#7D3A12" />
            <circle cx="23.2" cy="30.5" r="0.65" fill="#FFFFFF" opacity="0.75" />
            <path d="M21 34.5Q24 36.6 27 34.5" stroke="#7D3A12" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={19} cy={25.5} r={2.6} />
              <SparkleEye cx={29} cy={25.5} r={2.6} />
            </g>
          </g>
        </>
      )}

      {/* 17: Blue Whale */}
      {idx === 17 && (
        <>
          <BackdropDisc bg="#DCF0FF" />
          <g className="av-head">
            <g className="av-ears">
              <path
                d="M24 14.5V8.5M24 8.5C20.8 5.4 17.8 7.4 17.8 9.6M24 8.5C27.2 5.4 30.2 7.4 30.2 9.6"
                stroke="#58A8FA"
                strokeWidth="2.4"
                fill="none"
                strokeLinecap="round"
              />
              <circle cx="16.5" cy="11.2" r="1.2" fill="#93C9FC" />
              <circle cx="31.5" cy="11.2" r="1.2" fill="#93C9FC" />
            </g>
            <ellipse cx="24" cy="28" rx="16.2" ry="13.2" fill="#3B82F6" />
            <path
              d="M39.2 24.4A16.2 13.2 0 0 1 10.2 35A16.6 13.6 0 0 0 37.8 23.2Z"
              fill="#2260C9"
            />
            <ellipse cx="18.2" cy="19.6" rx="4.8" ry="2" transform="rotate(-16 18.2 19.6)" fill="#89BCFC" opacity="0.78" />
            {/* Pale ice belly */}
            <path d="M10.2 31.2Q24 41.2 37.8 31.2Q33.8 40.4 24 40.4Q14.2 40.4 10.2 31.2Z" fill="#E0EEFF" />
            <ellipse cx="13.6" cy="29.8" rx="2.4" ry="1.4" fill="#FF9EB5" opacity="0.6" />
            <ellipse cx="34.4" cy="29.8" rx="2.4" ry="1.4" fill="#FF9EB5" opacity="0.6" />
            <path d="M19.8 31.2Q24 34.4 28.2 31.2" stroke="#193A75" strokeWidth="2" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={17.2} cy={25.8} r={2.7} />
              <SparkleEye cx={30.8} cy={25.8} r={2.7} />
            </g>
          </g>
        </>
      )}

      {/* 18: Raccoon */}
      {idx === 18 && (
        <>
          <BackdropDisc bg="#E5F2EC" />
          <g className="av-head">
            <g className="av-ears">
              <path d="M9.8 21.5L12 8L22.2 14.5Z" fill="#5A687C" />
              <path d="M12.6 18.5L13.6 11.4L19.4 15.2Z" fill="#DCE4EE" />
              <path d="M38.2 21.5L36 8L25.8 14.5Z" fill="#5A687C" />
              <path d="M35.4 18.5L34.4 11.4L28.6 15.2Z" fill="#DCE4EE" />
            </g>
            <circle cx="24" cy="27.2" r="14.8" fill="#9AA8BA" />
            <path
              d="M37.8 22.2A14.8 14.8 0 0 1 11.4 34.8A15.2 15.2 0 0 0 36.2 21Z"
              fill="#768599"
            />
            <ellipse cx="19" cy="17" rx="4.2" ry="1.8" transform="rotate(-14 19 17)" fill="#C5D1DF" opacity="0.75" />
            {/* Signature bandit mask */}
            <ellipse cx="17.2" cy="26" rx="5.8" ry="4.7" transform="rotate(-10 17.2 26)" fill="#293346" />
            <ellipse cx="30.8" cy="26" rx="5.8" ry="4.7" transform="rotate(10 30.8 26)" fill="#293346" />
            {/* Puffy white muzzle */}
            <ellipse cx="24" cy="33.4" rx="6.8" ry="5" fill="#FFFFFF" />
            <path d="M18.2 35.4A6.5 4.6 0 0 0 29.8 35.4A6.8 5 0 0 1 18.2 35.4Z" fill="#DFE6F0" />
            <ellipse cx="24" cy="31.5" rx="3" ry="2.1" fill="#1B2133" />
            <circle cx="23.1" cy="30.9" r="0.7" fill="#FFFFFF" opacity="0.8" />
            <path d="M21.4 35.4Q24 37.2 26.6 35.4" stroke="#364156" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <circle cx="17.8" cy="25.8" r="2.4" fill="#FFFFFF" />
              <circle cx="18" cy="25.8" r="1.35" fill="#171D2E" />
              <circle cx="17.4" cy="25.2" r="0.55" fill="#FFFFFF" />
              <circle cx="30.2" cy="25.8" r="2.4" fill="#FFFFFF" />
              <circle cx="30" cy="25.8" r="1.35" fill="#171D2E" />
              <circle cx="29.5" cy="25.2" r="0.55" fill="#FFFFFF" />
            </g>
          </g>
        </>
      )}

      {/* 19: Honey Bee */}
      {idx === 19 && (
        <>
          <BackdropDisc bg="#FFF7D1" />
          <g className="av-head">
            <g className="av-ears">
              <ellipse cx="10.8" cy="26" rx="6.4" ry="5" transform="rotate(-14 10.8 26)" fill="#E2ECF7" />
              <ellipse cx="11.2" cy="25.2" rx="5.6" ry="4.2" transform="rotate(-14 11.2 25.2)" fill="#FFFFFF" />
              <ellipse cx="37.2" cy="26" rx="6.4" ry="5" transform="rotate(14 37.2 26)" fill="#E2ECF7" />
              <ellipse cx="36.8" cy="25.2" rx="5.6" ry="4.2" transform="rotate(14 36.8 25.2)" fill="#FFFFFF" />
              <path d="M19.2 15.2L16.2 8.8M28.8 15.2L31.8 8.8" stroke="#1E2338" strokeWidth="2" strokeLinecap="round" />
              <circle cx="15.8" cy="8.4" r="2.4" fill="#1E2338" />
              <circle cx="15.2" cy="7.7" r="0.75" fill="#636D8F" />
              <circle cx="32.2" cy="8.4" r="2.4" fill="#1E2338" />
              <circle cx="31.6" cy="7.7" r="0.75" fill="#636D8F" />
            </g>
            {/* Plump sunny bee body */}
            <ellipse cx="24" cy="28" rx="13.2" ry="13.6" fill="#FACC15" />
            <path
              d="M36.2 23.2A13.2 13.6 0 0 1 12.6 35.2A13.8 14 0 0 0 34.8 22Z"
              fill="#DFA407"
            />
            <ellipse cx="19.2" cy="18.8" rx="4.2" ry="1.9" transform="rotate(-16 19.2 18.8)" fill="#FFF2A1" opacity="0.82" />
            {/* Bee stripes */}
            <rect x="12.2" y="31.2" width="23.6" height="3.2" rx="1.6" fill="#1E2338" />
            <rect x="14.8" y="36.2" width="18.4" height="2.8" rx="1.4" fill="#1E2338" />
            {/* Rosy cheeks & happy smile */}
            <ellipse cx="14.8" cy="27.8" rx="2.4" ry="1.5" fill="#FF8C82" opacity="0.68" />
            <ellipse cx="33.2" cy="27.8" rx="2.4" ry="1.5" fill="#FF8C82" opacity="0.68" />
            <path d="M21.2 28.4Q24 30.8 26.8 28.4" stroke="#6B4A08" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <g className="av-eyes">
              <SparkleEye cx={18.5} cy={24.5} r={2.6} />
              <SparkleEye cx={29.5} cy={24.5} r={2.6} />
            </g>
          </g>
        </>
      )}
    </svg>
  );
};
