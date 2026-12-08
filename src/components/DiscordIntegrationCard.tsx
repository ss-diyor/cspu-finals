import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { DiscordChannelKey, DiscordIntegrationConfig } from '../types/quiz';
import { quizService } from '../services/quizService';
import { isValidDiscordWebhookUrl, normalizePortalBaseUrl } from '../lib/discord';
import { ToggleSwitch } from './ToggleSwitch';

interface DiscordIntegrationCardProps {
  config: DiscordIntegrationConfig;
  dbReady: boolean;
  onConfigUpdated: (next: DiscordIntegrationConfig, dbReady: boolean) => void;
}

export const DiscordIntegrationCard: React.FC<DiscordIntegrationCardProps> = ({
  config,
  dbReady,
  onConfigUpdated,
}) => {
  const { t } = useI18n();

  const [enabled, setEnabled] = useState<boolean>(config.enabled);
  const [adminUrl, setAdminUrl] = useState<string>(config.admin_webhook_url);
  const [announcementsUrl, setAnnouncementsUrl] = useState<string>(
    config.announcements_webhook_url
  );
  const [portalBaseUrl, setPortalBaseUrl] = useState<string>(config.portal_base_url);
  const [notifyContact, setNotifyContact] = useState<boolean>(config.notify_contact);
  const [notifySecurityAuth, setNotifySecurityAuth] = useState<boolean>(
    config.notify_security_auth
  );
  const [notifySecurityCritical, setNotifySecurityCritical] = useState<boolean>(
    config.notify_security_critical
  );
  const [syncBannerDefault, setSyncBannerDefault] = useState<boolean>(config.sync_banner_default);
  const [syncModalDefault, setSyncModalDefault] = useState<boolean>(
    config.sync_notice_modal_default
  );

  const [showAdminUrl, setShowAdminUrl] = useState(false);
  const [showAnnUrl, setShowAnnUrl] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingChannel, setTestingChannel] = useState<DiscordChannelKey | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setEnabled(config.enabled);
    setAdminUrl(config.admin_webhook_url);
    setAnnouncementsUrl(config.announcements_webhook_url);
    setPortalBaseUrl(config.portal_base_url);
    setNotifyContact(config.notify_contact);
    setNotifySecurityAuth(config.notify_security_auth);
    setNotifySecurityCritical(config.notify_security_critical);
    setSyncBannerDefault(config.sync_banner_default);
    setSyncModalDefault(config.sync_notice_modal_default);
  }, [config]);

  const adminUrlTrimmed = adminUrl.trim();
  const annUrlTrimmed = announcementsUrl.trim();
  const adminUrlValid = !adminUrlTrimmed || isValidDiscordWebhookUrl(adminUrlTrimmed);
  const annUrlValid = !annUrlTrimmed || isValidDiscordWebhookUrl(annUrlTrimmed);

  const resolveDiscordError = (err: unknown): string => {
    const code = err instanceof Error ? err.message : '';
    if (code === 'DISCORD_MIGRATION_REQUIRED') return t.discord.errMigrationRequired;
    if (code === 'DISCORD_WEBHOOK_MISSING') return t.discord.errWebhookMissing;
    if (code === 'DISCORD_INVALID_WEBHOOK_URL') return t.discord.errInvalidUrl;
    if (code === 'PG_NET_NOT_ENABLED') return t.discord.errPgNetDisabled;
    if (code === 'DISCORD_EMPTY_MESSAGE') return t.discord.errEmptyMessage;
    return code || t.discord.errSendFailed;
  };

  const buildPayload = (): Omit<DiscordIntegrationConfig, 'updated_at'> => ({
    enabled,
    admin_webhook_url: adminUrlTrimmed,
    announcements_webhook_url: annUrlTrimmed,
    notify_contact: notifyContact,
    notify_security_auth: notifySecurityAuth,
    notify_security_critical: notifySecurityCritical,
    sync_banner_default: syncBannerDefault,
    sync_notice_modal_default: syncModalDefault,
    portal_base_url: normalizePortalBaseUrl(portalBaseUrl),
  });

  const persistCurrent = async (): Promise<{
    config: DiscordIntegrationConfig;
    dbReady: boolean;
  } | null> => {
    if (!adminUrlValid || !annUrlValid) {
      setFeedback({ kind: 'error', text: t.discord.errInvalidUrl });
      return null;
    }
    setSaving(true);
    try {
      const res = await quizService.setDiscordIntegration(buildPayload());
      onConfigUpdated(res.config, res.dbReady);
      return res;
    } catch (err) {
      setFeedback({ kind: 'error', text: resolveDiscordError(err) });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const saved = await persistCurrent();
    if (saved) {
      setFeedback({ kind: 'success', text: t.discord.savedNotice });
    }
  };

  const handleSendTest = async (channel: DiscordChannelKey) => {
    setFeedback(null);
    const targetUrl = channel === 'admin' ? adminUrlTrimmed : annUrlTrimmed;
    if (!targetUrl) {
      setFeedback({ kind: 'error', text: t.discord.errWebhookMissing });
      return;
    }
    if (!isValidDiscordWebhookUrl(targetUrl)) {
      setFeedback({ kind: 'error', text: t.discord.errInvalidUrl });
      return;
    }

    const saved = await persistCurrent();
    if (!saved) return;

    setTestingChannel(channel);
    try {
      const res = await quizService.sendDiscordNotification({
        channel,
        tone: channel === 'admin' ? 'warning' : 'success',
        badge:
          channel === 'admin'
            ? 'CSPU Finals · Admin & Security (D1/D2)'
            : 'CSPU Finals · Announcements (D4)',
        title:
          channel === 'admin' ? t.discord.testAdminTitle : t.discord.testAnnouncementsTitle,
        description:
          channel === 'admin' ? t.discord.testAdminBody : t.discord.testAnnouncementsBody,
        link_label: channel === 'announcements' ? t.app.openPractice : undefined,
        link_url: channel === 'announcements' ? '/practice' : undefined,
        footer: t.discord.embedFooter,
      });
      setFeedback({
        kind: 'success',
        text: res.mode === 'demo' ? t.discord.testSentDemo : t.discord.testSentSuccess,
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: resolveDiscordError(err) });
    } finally {
      setTestingChannel(null);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="sheet rounded-xl p-6 sm:p-8 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#E7EEF6] text-[#1D3557] inline-flex items-center justify-center shrink-0 mt-0.5">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="currentColor"
            >
              <path d="M19.27 5.33A16.9 16.9 0 0 0 15.11 4c-.18.32-.39.75-.53 1.09a15.7 15.7 0 0 0-5.16 0C9.28 4.75 9.06 4.32 8.88 4a16.8 16.8 0 0 0-4.16 1.33C2.09 9.29 1.37 13.15 1.73 16.96a17 17 0 0 0 5.1 2.59c.41-.56.78-1.16 1.09-1.79-.6-.23-1.17-.51-1.72-.84.14-.11.29-.22.42-.33 3.31 1.54 6.91 1.54 10.18 0 .14.12.28.23.42.33-.55.33-1.12.61-1.72.84.31.63.68 1.23 1.09 1.79a16.9 16.9 0 0 0 5.1-2.59c.42-4.42-.72-8.25-2.42-11.63ZM8.68 14.62c-1 0-1.82-.92-1.82-2.05s.8-2.06 1.82-2.06c1.02 0 1.83.93 1.82 2.06 0 1.13-.81 2.05-1.82 2.05Zm6.64 0c-1 0-1.82-.92-1.82-2.05s.8-2.06 1.82-2.06c1.02 0 1.83.93 1.82 2.06 0 1.13-.8 2.05-1.82 2.05Z" />
            </svg>
          </span>

          <div className="space-y-1 min-w-0">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.discord.cardTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
              {t.discord.cardLead}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {config.enabled && (
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
              {t.discord.statusActive}
            </span>
          )}
          {dbReady && !quizService.isDemo && (
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E7EEF6] text-[#1D3557]">
              {t.discord.dbProtectedBadge}
            </span>
          )}
        </div>
      </div>

      {/* Master Toggle */}
      <ToggleSwitch
        checked={enabled}
        disabled={saving}
        onChange={setEnabled}
        label={`${t.discord.masterToggleLabel}: ${enabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
        description={t.discord.masterToggleDesc}
      />

      {/* Webhook Endpoints */}
      <div className="surface-subtle rounded-xl p-4 sm:p-5 space-y-4">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#181A1F]">
            {t.discord.webhooksHeading}
          </div>
          <p className="text-xs text-[#767D8A] leading-relaxed">{t.discord.webhooksLead}</p>
        </div>

        {/* Admin & Security Channel Webhook (D1 + D2) */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#181A1F]">
              {t.discord.adminWebhookLabel}
            </label>
            <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded bg-[#FFFFFF] text-[#4E5563]">
              D1 · D2
            </span>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                type={showAdminUrl ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                maxLength={320}
                value={adminUrl}
                onChange={(e) => setAdminUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="field-input bg-[#FFFFFF] font-mono-tabular text-xs sm:text-sm pr-16"
              />
              <button
                type="button"
                onClick={() => setShowAdminUrl((prev) => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold px-2 py-1 rounded text-[#4E5563] hover:text-[#181A1F] cursor-pointer"
              >
                {showAdminUrl ? t.discord.hideBtn : t.discord.showBtn}
              </button>
            </div>
            <button
              type="button"
              disabled={saving || testingChannel !== null || !adminUrlTrimmed || !adminUrlValid}
              onClick={() => void handleSendTest('admin')}
              className="btn-secondary text-xs py-2.5 px-3.5 whitespace-nowrap shrink-0"
            >
              {testingChannel === 'admin' ? t.discord.sendingBtn : t.discord.testBtn}
            </button>
          </div>
          {!adminUrlValid && (
            <p className="text-[11px] font-medium text-[#9E2A2B]">{t.discord.errInvalidUrl}</p>
          )}
        </div>

        {/* Student Announcements Channel Webhook (D4) */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#181A1F]">
              {t.discord.announcementsWebhookLabel}
            </label>
            <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded bg-[#FFFFFF] text-[#4E5563]">
              D4
            </span>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                type={showAnnUrl ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                maxLength={320}
                value={announcementsUrl}
                onChange={(e) => setAnnouncementsUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="field-input bg-[#FFFFFF] font-mono-tabular text-xs sm:text-sm pr-16"
              />
              <button
                type="button"
                onClick={() => setShowAnnUrl((prev) => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold px-2 py-1 rounded text-[#4E5563] hover:text-[#181A1F] cursor-pointer"
              >
                {showAnnUrl ? t.discord.hideBtn : t.discord.showBtn}
              </button>
            </div>
            <button
              type="button"
              disabled={saving || testingChannel !== null || !annUrlTrimmed || !annUrlValid}
              onClick={() => void handleSendTest('announcements')}
              className="btn-secondary text-xs py-2.5 px-3.5 whitespace-nowrap shrink-0"
            >
              {testingChannel === 'announcements' ? t.discord.sendingBtn : t.discord.testBtn}
            </button>
          </div>
          {!annUrlValid && (
            <p className="text-[11px] font-medium text-[#9E2A2B]">{t.discord.errInvalidUrl}</p>
          )}
        </div>

        {/* Portal Base URL for clickable relative links inside Discord Embeds */}
        <div className="space-y-1.5 pt-1">
          <label className="block text-xs font-semibold text-[#181A1F]">
            {t.discord.portalBaseUrlLabel}
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="url"
              maxLength={180}
              value={portalBaseUrl}
              onChange={(e) => setPortalBaseUrl(e.target.value)}
              placeholder="https://cspu-finals.vercel.app"
              className="field-input bg-[#FFFFFF] font-mono-tabular text-xs sm:text-sm flex-1"
            />
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
                  setPortalBaseUrl(window.location.origin);
                }
              }}
              className="btn-ghost text-xs py-2 px-3 text-[#1D3557] whitespace-nowrap shrink-0"
            >
              {t.discord.useCurrentOriginBtn}
            </button>
          </div>
          <p className="text-[11px] text-[#767D8A] leading-relaxed">
            {t.discord.portalBaseUrlHint}
          </p>
        </div>
      </div>

      {/* Event Rules (D1, D2, D4) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="surface-subtle rounded-xl p-4">
          <ToggleSwitch
            checked={notifyContact}
            disabled={saving}
            onChange={setNotifyContact}
            label={t.discord.ruleContactLabel}
            description={t.discord.ruleContactDesc}
          />
        </div>

        <div className="surface-subtle rounded-xl p-4">
          <ToggleSwitch
            checked={notifySecurityAuth}
            disabled={saving}
            onChange={setNotifySecurityAuth}
            label={t.discord.ruleSecurityAuthLabel}
            description={t.discord.ruleSecurityAuthDesc}
          />
        </div>

        <div className="surface-subtle rounded-xl p-4">
          <ToggleSwitch
            checked={notifySecurityCritical}
            disabled={saving}
            onChange={setNotifySecurityCritical}
            label={t.discord.ruleSecurityCriticalLabel}
            description={t.discord.ruleSecurityCriticalDesc}
          />
        </div>

        <div className="surface-subtle rounded-xl p-4 space-y-3">
          <ToggleSwitch
            checked={syncBannerDefault}
            disabled={saving}
            onChange={setSyncBannerDefault}
            label={t.discord.ruleSyncBannerLabel}
            description={t.discord.ruleSyncBannerDesc}
          />
          <ToggleSwitch
            checked={syncModalDefault}
            disabled={saving}
            onChange={setSyncModalDefault}
            label={t.discord.ruleSyncModalLabel}
            description={t.discord.ruleSyncModalDesc}
          />
        </div>
      </div>

      {!dbReady && !quizService.isDemo && (
        <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs leading-relaxed">
          {t.discord.dbLocalNote}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium ${
            feedback.kind === 'error'
              ? 'bg-[#F8E8E8] text-[#9E2A2B]'
              : 'bg-[#E5F2EC] text-[#1F6B48]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        <button
          type="submit"
          disabled={saving || !adminUrlValid || !annUrlValid}
          className="btn-primary text-sm"
        >
          {saving ? t.app.saving : t.discord.saveBtn}
        </button>
      </div>
    </form>
  );
};
