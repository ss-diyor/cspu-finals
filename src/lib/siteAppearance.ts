import type {
  BrandAccentPreset,
  SeasonalEffectMode,
  SiteAppearanceConfig,
} from '../types/quiz';

export const DEFAULT_SITE_APPEARANCE: SiteAppearanceConfig = {
  seasonal_effect: 'snow',
  brand_accent: 'navy',
  countdown_enabled: false,
  countdown_label: '',
  countdown_target_at: null,
  home_badge_override: '',
  department_subtitle: '',
  footer_note_override: '',
  maintenance_enabled: false,
  maintenance_title: '',
  maintenance_message: '',
  maintenance_eta: '',
  updated_at: null,
};

const VALID_EFFECTS: ReadonlySet<SeasonalEffectMode> = new Set([
  'none',
  'snow',
  'spring',
  'autumn',
  'celebration',
]);

const VALID_ACCENTS: ReadonlySet<BrandAccentPreset> = new Set([
  'navy',
  'emerald',
  'burgundy',
  'slate',
]);

export function normalizeSiteAppearance(raw: unknown): SiteAppearanceConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SITE_APPEARANCE };
  }
  const obj = raw as Record<string, unknown>;
  const eff =
    typeof obj.seasonal_effect === 'string' && VALID_EFFECTS.has(obj.seasonal_effect as SeasonalEffectMode)
      ? (obj.seasonal_effect as SeasonalEffectMode)
      : DEFAULT_SITE_APPEARANCE.seasonal_effect;
  const accent =
    typeof obj.brand_accent === 'string' && VALID_ACCENTS.has(obj.brand_accent as BrandAccentPreset)
      ? (obj.brand_accent as BrandAccentPreset)
      : DEFAULT_SITE_APPEARANCE.brand_accent;

  const targetRaw =
    typeof obj.countdown_target_at === 'string' && obj.countdown_target_at.trim()
      ? obj.countdown_target_at.trim()
      : null;

  return {
    seasonal_effect: eff,
    brand_accent: accent,
    countdown_enabled: Boolean(obj.countdown_enabled),
    countdown_label: typeof obj.countdown_label === 'string' ? obj.countdown_label.slice(0, 120) : '',
    countdown_target_at: targetRaw,
    home_badge_override:
      typeof obj.home_badge_override === 'string' ? obj.home_badge_override.slice(0, 90) : '',
    department_subtitle:
      typeof obj.department_subtitle === 'string' ? obj.department_subtitle.slice(0, 90) : '',
    footer_note_override:
      typeof obj.footer_note_override === 'string' ? obj.footer_note_override.slice(0, 120) : '',
    maintenance_enabled: Boolean(obj.maintenance_enabled),
    maintenance_title:
      typeof obj.maintenance_title === 'string' ? obj.maintenance_title.slice(0, 120) : '',
    maintenance_message:
      typeof obj.maintenance_message === 'string' ? obj.maintenance_message.slice(0, 420) : '',
    maintenance_eta:
      typeof obj.maintenance_eta === 'string' ? obj.maintenance_eta.slice(0, 60) : '',
    updated_at: typeof obj.updated_at === 'string' ? obj.updated_at : null,
  };
}

export function applyBrandAccentToDocument(accent: BrandAccentPreset): void {
  if (typeof document === 'undefined') return;
  if (accent === 'navy') {
    document.documentElement.removeAttribute('data-accent');
  } else {
    document.documentElement.setAttribute('data-accent', accent);
  }
}

export interface CountdownRemaining {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function getCountdownRemaining(
  targetIso: string | null | undefined,
  nowMs = Date.now()
): CountdownRemaining | null {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return null;
  const totalMs = targetMs - nowMs;
  if (totalMs <= 0) return null;

  const totalSec = Math.floor(totalMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { totalMs, days, hours, minutes, seconds };
}

export function isCountdownActive(config: SiteAppearanceConfig, nowMs = Date.now()): boolean {
  if (!config.countdown_enabled) return false;
  return getCountdownRemaining(config.countdown_target_at, nowMs) !== null;
}

export const BRAND_ACCENT_META: Record<
  BrandAccentPreset,
  { lightPrimary: string; lightWash: string; darkPrimary: string }
> = {
  navy: { lightPrimary: '#1D3557', lightWash: '#E7EEF6', darkPrimary: '#3B699E' },
  emerald: { lightPrimary: '#1B5E4B', lightWash: '#E3F2EC', darkPrimary: '#2E8B6F' },
  burgundy: { lightPrimary: '#6E2334', lightWash: '#F5E6EA', darkPrimary: '#A64359' },
  slate: { lightPrimary: '#2D3A4B', lightWash: '#E8ECF1', darkPrimary: '#526780' },
};
