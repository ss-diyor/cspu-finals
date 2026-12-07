import type {
  AnnouncementTone,
  BrandAccentPreset,
  ButtonCapStyle,
  CampusQuickLink,
  SeasonalDensity,
  SeasonalEffectMode,
  SiteAppearanceConfig,
} from '../types/quiz';

export const DEFAULT_SITE_APPEARANCE: SiteAppearanceConfig = {
  seasonal_effect: 'snow',
  seasonal_density: 'balanced',
  button_cap_style: 'auto',
  brand_accent: 'navy',
  countdown_enabled: false,
  countdown_label: '',
  countdown_target_at: null,
  home_badge_override: '',
  home_hero_title_override: '',
  home_hero_lead_override: '',
  home_poster_url: '',
  department_subtitle: '',
  footer_note_override: '',
  hide_open_tests: false,
  hide_live_arena: false,
  footer_links: [],
  notice_modal_enabled: false,
  notice_modal_tone: 'info',
  notice_modal_title: '',
  notice_modal_body: '',
  notice_modal_ack_label: '',
  notice_modal_link_label: '',
  notice_modal_link_url: '',
  notice_modal_expires_at: null,
  notice_modal_version: '',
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

const VALID_DENSITIES: ReadonlySet<SeasonalDensity> = new Set([
  'calm',
  'balanced',
  'festive',
]);

const VALID_CAP_STYLES: ReadonlySet<ButtonCapStyle> = new Set([
  'auto',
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

const VALID_NOTICE_TONES: ReadonlySet<AnnouncementTone> = new Set([
  'info',
  'warning',
  'urgent',
  'success',
]);

export function isSafeCampusUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeCampusLinks(raw: unknown): CampusQuickLink[] {
  if (!Array.isArray(raw)) return [];
  const out: CampusQuickLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 48) : '';
    const url = typeof rec.url === 'string' ? rec.url.trim().slice(0, 300) : '';
    if (label && isSafeCampusUrl(url)) {
      out.push({ label, url });
      if (out.length >= 3) break;
    }
  }
  return out;
}

export function resolveEffectiveButtonCapStyle(
  style: ButtonCapStyle,
  seasonalEffect: SeasonalEffectMode
): Exclude<ButtonCapStyle, 'auto'> {
  if (style !== 'auto') return style;
  if (seasonalEffect === 'spring' || seasonalEffect === 'autumn' || seasonalEffect === 'celebration') {
    return seasonalEffect;
  }
  return 'snow';
}

export function normalizeSiteAppearance(raw: unknown): SiteAppearanceConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SITE_APPEARANCE };
  }
  const obj = raw as Record<string, unknown>;
  const eff =
    typeof obj.seasonal_effect === 'string' && VALID_EFFECTS.has(obj.seasonal_effect as SeasonalEffectMode)
      ? (obj.seasonal_effect as SeasonalEffectMode)
      : DEFAULT_SITE_APPEARANCE.seasonal_effect;
  const density =
    typeof obj.seasonal_density === 'string' && VALID_DENSITIES.has(obj.seasonal_density as SeasonalDensity)
      ? (obj.seasonal_density as SeasonalDensity)
      : DEFAULT_SITE_APPEARANCE.seasonal_density;
  const capStyle =
    typeof obj.button_cap_style === 'string' && VALID_CAP_STYLES.has(obj.button_cap_style as ButtonCapStyle)
      ? (obj.button_cap_style as ButtonCapStyle)
      : DEFAULT_SITE_APPEARANCE.button_cap_style;
  const accent =
    typeof obj.brand_accent === 'string' && VALID_ACCENTS.has(obj.brand_accent as BrandAccentPreset)
      ? (obj.brand_accent as BrandAccentPreset)
      : DEFAULT_SITE_APPEARANCE.brand_accent;

  const targetRaw =
    typeof obj.countdown_target_at === 'string' && obj.countdown_target_at.trim()
      ? obj.countdown_target_at.trim()
      : null;

  const noticeTone =
    typeof obj.notice_modal_tone === 'string' &&
    VALID_NOTICE_TONES.has(obj.notice_modal_tone as AnnouncementTone)
      ? (obj.notice_modal_tone as AnnouncementTone)
      : DEFAULT_SITE_APPEARANCE.notice_modal_tone;

  const noticeExpiresRaw =
    typeof obj.notice_modal_expires_at === 'string' && obj.notice_modal_expires_at.trim()
      ? obj.notice_modal_expires_at.trim()
      : null;

  return {
    seasonal_effect: eff,
    seasonal_density: density,
    button_cap_style: capStyle,
    brand_accent: accent,
    countdown_enabled: Boolean(obj.countdown_enabled),
    countdown_label: typeof obj.countdown_label === 'string' ? obj.countdown_label.slice(0, 120) : '',
    countdown_target_at: targetRaw,
    home_badge_override:
      typeof obj.home_badge_override === 'string' ? obj.home_badge_override.slice(0, 90) : '',
    home_hero_title_override:
      typeof obj.home_hero_title_override === 'string'
        ? obj.home_hero_title_override.slice(0, 140)
        : '',
    home_hero_lead_override:
      typeof obj.home_hero_lead_override === 'string'
        ? obj.home_hero_lead_override.slice(0, 320)
        : '',
    home_poster_url:
      typeof obj.home_poster_url === 'string' ? obj.home_poster_url.trim().slice(0, 500) : '',
    department_subtitle:
      typeof obj.department_subtitle === 'string' ? obj.department_subtitle.slice(0, 90) : '',
    footer_note_override:
      typeof obj.footer_note_override === 'string' ? obj.footer_note_override.slice(0, 120) : '',
    hide_open_tests: Boolean(obj.hide_open_tests),
    hide_live_arena: Boolean(obj.hide_live_arena),
    footer_links: normalizeCampusLinks(obj.footer_links),
    notice_modal_enabled: Boolean(obj.notice_modal_enabled),
    notice_modal_tone: noticeTone,
    notice_modal_title:
      typeof obj.notice_modal_title === 'string' ? obj.notice_modal_title.slice(0, 120) : '',
    notice_modal_body:
      typeof obj.notice_modal_body === 'string' ? obj.notice_modal_body.slice(0, 1200) : '',
    notice_modal_ack_label:
      typeof obj.notice_modal_ack_label === 'string' ? obj.notice_modal_ack_label.slice(0, 48) : '',
    notice_modal_link_label:
      typeof obj.notice_modal_link_label === 'string'
        ? obj.notice_modal_link_label.slice(0, 60)
        : '',
    notice_modal_link_url:
      typeof obj.notice_modal_link_url === 'string'
        ? obj.notice_modal_link_url.trim().slice(0, 300)
        : '',
    notice_modal_expires_at: noticeExpiresRaw,
    notice_modal_version:
      typeof obj.notice_modal_version === 'string' ? obj.notice_modal_version.slice(0, 80) : '',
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

export function isNoticeModalActive(config: SiteAppearanceConfig, nowMs = Date.now()): boolean {
  if (!config.notice_modal_enabled) return false;
  if (!config.notice_modal_title.trim() && !config.notice_modal_body.trim()) return false;
  if (config.notice_modal_expires_at) {
    const expMs = Date.parse(config.notice_modal_expires_at);
    if (Number.isFinite(expMs) && expMs <= nowMs) return false;
  }
  return true;
}

export function getNoticeModalVersionKey(config: SiteAppearanceConfig): string {
  const explicit = config.notice_modal_version.trim();
  if (explicit) return explicit;
  return [
    config.notice_modal_tone,
    config.notice_modal_title.trim(),
    config.notice_modal_body.trim(),
    config.notice_modal_link_url.trim(),
    config.notice_modal_expires_at ?? '',
  ].join('|');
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
