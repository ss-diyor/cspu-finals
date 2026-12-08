import type { DiscordIntegrationConfig } from '../types/quiz';

export const DEFAULT_DISCORD_CONFIG: DiscordIntegrationConfig = {
  enabled: false,
  admin_webhook_url: '',
  announcements_webhook_url: '',
  notify_contact: true,
  notify_security_auth: true,
  notify_security_critical: true,
  sync_banner_default: false,
  sync_notice_modal_default: false,
  portal_base_url: '',
  updated_at: null,
};

const DISCORD_WEBHOOK_RE =
  /^https:\/\/(canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\/[0-9]{15,25}\/[A-Za-z0-9_-]{20,120}(\?.*)?$/;

export function isValidDiscordWebhookUrl(raw: string): boolean {
  return DISCORD_WEBHOOK_RE.test(raw.trim());
}

export function normalizePortalBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    }
    return '';
  } catch {
    return '';
  }
}

export function normalizeDiscordConfig(raw: unknown): DiscordIntegrationConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DISCORD_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    enabled: Boolean(obj.enabled),
    admin_webhook_url:
      typeof obj.admin_webhook_url === 'string' ? obj.admin_webhook_url.trim().slice(0, 320) : '',
    announcements_webhook_url:
      typeof obj.announcements_webhook_url === 'string'
        ? obj.announcements_webhook_url.trim().slice(0, 320)
        : '',
    notify_contact: obj.notify_contact !== false,
    notify_security_auth: obj.notify_security_auth !== false,
    notify_security_critical: obj.notify_security_critical !== false,
    sync_banner_default: Boolean(obj.sync_banner_default),
    sync_notice_modal_default: Boolean(obj.sync_notice_modal_default),
    portal_base_url:
      typeof obj.portal_base_url === 'string' ? normalizePortalBaseUrl(obj.portal_base_url) : '',
    updated_at: typeof obj.updated_at === 'string' ? obj.updated_at : null,
  };
}
