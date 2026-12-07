import React, { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  AnnouncementBannerConfig,
  AnnouncementTone,
  BrandAccentPreset,
  SeasonalEffectMode,
  SiteAppearanceConfig,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { BRAND_ACCENT_META } from '../../lib/siteAppearance';
import { AnnouncementBanner } from '../../components/AnnouncementBanner';
import { ExamCountdownBar } from '../../components/ExamCountdownBar';
import { SeasonalEffectIcon } from '../../components/SeasonalOverlay';
import { SnowCapIcon, SnowCapWrap } from '../../components/SnowCap';
import { ToggleSwitch } from '../../components/ToggleSwitch';

interface AdminAppearanceTabProps {
  appearance: SiteAppearanceConfig;
  appearanceDbReady: boolean;
  appearanceBusy: boolean;
  onSaveAppearance: (next: Omit<SiteAppearanceConfig, 'updated_at'>) => Promise<void>;
  snowCapsEnabled: boolean;
  snowCapsDbReady: boolean;
  snowCapsBusy: boolean;
  onToggleSnowCaps: (next: boolean) => void;
  announcement: AnnouncementBannerConfig;
  announcementDbReady: boolean;
  announcementBusy: boolean;
  onSaveAnnouncement: (next: Omit<AnnouncementBannerConfig, 'updated_at'>) => Promise<void>;
}

function isoToDatetimeLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

export const AdminAppearanceTab: React.FC<AdminAppearanceTabProps> = ({
  appearance,
  appearanceDbReady,
  appearanceBusy,
  onSaveAppearance,
  snowCapsEnabled,
  snowCapsDbReady,
  snowCapsBusy,
  onToggleSnowCaps,
  announcement,
  announcementDbReady,
  announcementBusy,
  onSaveAnnouncement,
}) => {
  const { t } = useI18n();

  // Announcement draft state
  const [bannerEnabled, setBannerEnabled] = useState<boolean>(announcement.enabled);
  const [bannerTitle, setBannerTitle] = useState<string>(announcement.title);
  const [bannerMessage, setBannerMessage] = useState<string>(announcement.message);
  const [bannerTone, setBannerTone] = useState<AnnouncementTone>(announcement.tone);
  const [bannerLinkLabel, setBannerLinkLabel] = useState<string>(announcement.link_label);
  const [bannerLinkUrl, setBannerLinkUrl] = useState<string>(announcement.link_url);
  const [bannerDismissible, setBannerDismissible] = useState<boolean>(announcement.dismissible);
  const [bannerExpiresLocal, setBannerExpiresLocal] = useState<string>(() =>
    isoToDatetimeLocal(announcement.expires_at)
  );
  const [bannerSavedNotice, setBannerSavedNotice] = useState(false);

  // Countdown draft state
  const [countdownEnabled, setCountdownEnabled] = useState<boolean>(appearance.countdown_enabled);
  const [countdownLabel, setCountdownLabel] = useState<string>(appearance.countdown_label);
  const [countdownTargetLocal, setCountdownTargetLocal] = useState<string>(() =>
    isoToDatetimeLocal(appearance.countdown_target_at)
  );
  const [countdownSaved, setCountdownSaved] = useState(false);

  // Identity / Branding draft state
  const [homeBadge, setHomeBadge] = useState<string>(appearance.home_badge_override);
  const [deptSubtitle, setDeptSubtitle] = useState<string>(appearance.department_subtitle);
  const [footerNote, setFooterNote] = useState<string>(appearance.footer_note_override);
  const [brandingSaved, setBrandingSaved] = useState(false);

  // Maintenance draft state
  const [maintEnabled, setMaintEnabled] = useState<boolean>(appearance.maintenance_enabled);
  const [maintTitle, setMaintTitle] = useState<string>(appearance.maintenance_title);
  const [maintMessage, setMaintMessage] = useState<string>(appearance.maintenance_message);
  const [maintEta, setMaintEta] = useState<string>(appearance.maintenance_eta);
  const [maintSaved, setMaintSaved] = useState(false);

  useEffect(() => {
    setBannerEnabled(announcement.enabled);
    setBannerTitle(announcement.title);
    setBannerMessage(announcement.message);
    setBannerTone(announcement.tone);
    setBannerLinkLabel(announcement.link_label);
    setBannerLinkUrl(announcement.link_url);
    setBannerDismissible(announcement.dismissible);
    setBannerExpiresLocal(isoToDatetimeLocal(announcement.expires_at));
  }, [announcement]);

  useEffect(() => {
    setCountdownEnabled(appearance.countdown_enabled);
    setCountdownLabel(appearance.countdown_label);
    setCountdownTargetLocal(isoToDatetimeLocal(appearance.countdown_target_at));
    setHomeBadge(appearance.home_badge_override);
    setDeptSubtitle(appearance.department_subtitle);
    setFooterNote(appearance.footer_note_override);
    setMaintEnabled(appearance.maintenance_enabled);
    setMaintTitle(appearance.maintenance_title);
    setMaintMessage(appearance.maintenance_message);
    setMaintEta(appearance.maintenance_eta);
  }, [appearance]);

  const toBasePayload = (): Omit<SiteAppearanceConfig, 'updated_at'> => ({
    seasonal_effect: appearance.seasonal_effect,
    brand_accent: appearance.brand_accent,
    countdown_enabled: appearance.countdown_enabled,
    countdown_label: appearance.countdown_label,
    countdown_target_at: appearance.countdown_target_at,
    home_badge_override: appearance.home_badge_override,
    department_subtitle: appearance.department_subtitle,
    footer_note_override: appearance.footer_note_override,
    maintenance_enabled: appearance.maintenance_enabled,
    maintenance_title: appearance.maintenance_title,
    maintenance_message: appearance.maintenance_message,
    maintenance_eta: appearance.maintenance_eta,
  });

  const handleSelectSeasonal = async (mode: SeasonalEffectMode) => {
    await onSaveAppearance({
      ...toBasePayload(),
      seasonal_effect: mode,
    });
  };

  const handleSelectAccent = async (accent: BrandAccentPreset) => {
    await onSaveAppearance({
      ...toBasePayload(),
      brand_accent: accent,
    });
  };

  const handleSubmitBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    const expiresIso = bannerExpiresLocal ? new Date(bannerExpiresLocal).toISOString() : null;
    await onSaveAnnouncement({
      enabled: bannerEnabled,
      title: bannerTitle.trim(),
      message: bannerMessage.trim(),
      tone: bannerTone,
      link_label: bannerLinkLabel.trim(),
      link_url: bannerLinkUrl.trim(),
      dismissible: bannerDismissible,
      expires_at: expiresIso && !Number.isNaN(Date.parse(expiresIso)) ? expiresIso : null,
    });
    setBannerSavedNotice(true);
    window.setTimeout(() => setBannerSavedNotice(false), 2600);
  };

  const handleSubmitCountdown = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetIso = countdownTargetLocal ? new Date(countdownTargetLocal).toISOString() : null;
    await onSaveAppearance({
      ...toBasePayload(),
      countdown_enabled: countdownEnabled,
      countdown_label: countdownLabel.trim(),
      countdown_target_at: targetIso && !Number.isNaN(Date.parse(targetIso)) ? targetIso : null,
    });
    setCountdownSaved(true);
    window.setTimeout(() => setCountdownSaved(false), 2600);
  };

  const handleSubmitBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveAppearance({
      ...toBasePayload(),
      home_badge_override: homeBadge.trim(),
      department_subtitle: deptSubtitle.trim(),
      footer_note_override: footerNote.trim(),
    });
    setBrandingSaved(true);
    window.setTimeout(() => setBrandingSaved(false), 2600);
  };

  const handleResetBranding = async () => {
    setHomeBadge('');
    setDeptSubtitle('');
    setFooterNote('');
    await onSaveAppearance({
      ...toBasePayload(),
      home_badge_override: '',
      department_subtitle: '',
      footer_note_override: '',
    });
    setBrandingSaved(true);
    window.setTimeout(() => setBrandingSaved(false), 2600);
  };

  const handleSubmitMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveAppearance({
      ...toBasePayload(),
      maintenance_enabled: maintEnabled,
      maintenance_title: maintTitle.trim(),
      maintenance_message: maintMessage.trim(),
      maintenance_eta: maintEta.trim(),
    });
    setMaintSaved(true);
    window.setTimeout(() => setMaintSaved(false), 2600);
  };

  const seasonalOptions: Array<{
    id: SeasonalEffectMode;
    label: string;
    desc: string;
    swatch: string;
  }> = [
    {
      id: 'none',
      label: t.appearance.seasonNone,
      desc: t.appearance.seasonNoneDesc,
      swatch: '#767D8A',
    },
    {
      id: 'snow',
      label: t.appearance.seasonSnow,
      desc: t.appearance.seasonSnowDesc,
      swatch: '#527DB2',
    },
    {
      id: 'spring',
      label: t.appearance.seasonSpring,
      desc: t.appearance.seasonSpringDesc,
      swatch: '#D97798',
    },
    {
      id: 'autumn',
      label: t.appearance.seasonAutumn,
      desc: t.appearance.seasonAutumnDesc,
      swatch: '#C96B28',
    },
    {
      id: 'celebration',
      label: t.appearance.seasonCelebration,
      desc: t.appearance.seasonCelebrationDesc,
      swatch: '#C5932E',
    },
  ];

  const accentOptions: Array<{ id: BrandAccentPreset; label: string; desc: string }> = [
    { id: 'navy', label: t.appearance.accentNavy, desc: t.appearance.accentNavyDesc },
    { id: 'emerald', label: t.appearance.accentEmerald, desc: t.appearance.accentEmeraldDesc },
    { id: 'burgundy', label: t.appearance.accentBurgundy, desc: t.appearance.accentBurgundyDesc },
    { id: 'slate', label: t.appearance.accentSlate, desc: t.appearance.accentSlateDesc },
  ];

  const countdownPreviewIso = countdownTargetLocal
    ? (() => {
        const iso = new Date(countdownTargetLocal).toISOString();
        return Number.isNaN(Date.parse(iso)) ? null : iso;
      })()
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.appearance.pageTitle}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1 max-w-2xl leading-relaxed">
            {t.appearance.pageLead}
          </p>
        </div>

        {appearanceDbReady && snowCapsDbReady && !quizService.isDemo && (
          <span className="text-[11px] font-semibold px-3 py-1 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
            {t.adminPro.snowDbSynced}
          </span>
        )}
      </div>

      {/* Active Maintenance Reminder for Admin */}
      {appearance.maintenance_enabled && (
        <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm font-medium">{t.appearance.maintActiveAdminBanner}</div>
          <button
            type="button"
            disabled={appearanceBusy}
            onClick={() =>
              void onSaveAppearance({
                ...toBasePayload(),
                maintenance_enabled: false,
              })
            }
            className="btn-secondary text-xs py-1.5 px-3 shrink-0"
          >
            {t.appearance.maintDisableNowBtn}
          </button>
        </div>
      )}

      {/* 1. Seasonal Atmosphere & Button Snow Caps */}
      <section className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.appearance.seasonalCardTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
            {t.appearance.seasonalCardLead}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {seasonalOptions.map((opt) => {
            const active = appearance.seasonal_effect === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={appearanceBusy}
                onClick={() => void handleSelectSeasonal(opt.id)}
                className={`text-left rounded-xl p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                  active
                    ? 'bg-[#1D3557] text-[#FFFFFF] shadow-md'
                    : 'bg-[#F6F5F0] text-[#181A1F] hover:bg-[#EFEDE6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#FFFFFF]/15 text-[#FFFFFF]' : 'bg-[#FFFFFF] text-[#181A1F]'
                    }`}
                    style={!active ? { color: opt.swatch } : undefined}
                  >
                    <SeasonalEffectIcon mode={opt.id} className="w-4 h-4" />
                  </span>
                  {active && (
                    <span className="text-[10px] font-mono-tabular font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FFFFFF]/20 text-[#FFFFFF]">
                      {t.adminPro.snowOn}
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-sm font-semibold leading-snug">{opt.label}</div>
                  <div
                    className={`text-[11.5px] leading-snug mt-0.5 ${
                      active ? 'text-[#FFFFFF]/80' : 'text-[#767D8A]'
                    }`}
                  >
                    {opt.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Independent Button Snow Caps Control + Live Preview */}
        <div className="surface-subtle rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="inline-flex items-center gap-2 mb-1.5">
              <SnowCapIcon className="w-4 h-4 text-[#1D3557] shrink-0" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#4E5563]">
                {t.adminPro.snowCapsLabel}
              </span>
            </div>
            <ToggleSwitch
              checked={snowCapsEnabled}
              disabled={snowCapsBusy}
              onChange={onToggleSnowCaps}
              label={`${t.adminPro.snowCapsLabel}: ${snowCapsEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
              description={t.adminPro.snowCapsCardDesc}
            />
          </div>

          <div className="shrink-0 pt-2 sm:pt-0">
            <SnowCapWrap
              variant="button"
              enabled={snowCapsEnabled}
              className="relative inline-flex"
            >
              <button
                type="button"
                onClick={() => onToggleSnowCaps(!snowCapsEnabled)}
                disabled={snowCapsBusy}
                className="btn-primary min-h-[42px] px-5 text-xs font-semibold cursor-pointer"
              >
                {t.adminPro.snowCapsPreviewBtn}
              </button>
            </SnowCapWrap>
          </div>
        </div>
      </section>

      {/* 2. Platform Brand Accent Palette */}
      <section className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.appearance.accentCardTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
            {t.appearance.accentCardLead}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {accentOptions.map((opt) => {
            const active = appearance.brand_accent === opt.id;
            const meta = BRAND_ACCENT_META[opt.id];
            return (
              <button
                key={opt.id}
                type="button"
                disabled={appearanceBusy}
                onClick={() => void handleSelectAccent(opt.id)}
                className={`text-left rounded-xl p-4 transition-all cursor-pointer space-y-3 ${
                  active
                    ? 'bg-[#E7EEF6] shadow-sm'
                    : 'bg-[#F6F5F0] hover:bg-[#EFEDE6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-lg shrink-0"
                      style={{ backgroundColor: meta.lightPrimary }}
                    />
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-lg shrink-0"
                      style={{ backgroundColor: meta.lightWash }}
                    />
                  </div>
                  {active && (
                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#1D3557] text-[#FFFFFF]">
                      {t.app.active}
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#181A1F]">{opt.label}</div>
                  <div className="text-xs text-[#767D8A] mt-0.5">{opt.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Global Site-Wide Announcement Banner */}
      <form onSubmit={handleSubmitBanner} className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.announcement.cardTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl leading-relaxed">
              {t.announcement.cardLead}
            </p>
          </div>
          {announcementDbReady && !quizService.isDemo && (
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
              {t.announcement.dbSynced}
            </span>
          )}
        </div>

        <ToggleSwitch
          checked={bannerEnabled}
          disabled={announcementBusy}
          onChange={setBannerEnabled}
          label={bannerEnabled ? t.announcement.statusActive : t.announcement.statusInactive}
          description={t.announcement.enableDesc}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.badgeTitleLabel}
            </label>
            <input
              type="text"
              maxLength={140}
              value={bannerTitle}
              onChange={(e) => setBannerTitle(e.target.value)}
              placeholder={t.announcement.badgeTitlePlaceholder}
              className="field-input text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.messageLabel}
            </label>
            <input
              type="text"
              maxLength={400}
              value={bannerMessage}
              onChange={(e) => setBannerMessage(e.target.value)}
              placeholder={t.announcement.messagePlaceholder}
              className="field-input text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.toneLabel}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['info', 'success', 'warning', 'urgent'] as AnnouncementTone[]).map((tone) => {
                const active = bannerTone === tone;
                const toneLabels: Record<AnnouncementTone, string> = {
                  info: t.announcement.toneInfo,
                  success: t.announcement.toneSuccess,
                  warning: t.announcement.toneWarning,
                  urgent: t.announcement.toneUrgent,
                };
                return (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setBannerTone(tone)}
                    className={`px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#4E5563] hover:text-[#181A1F]'
                    }`}
                  >
                    {toneLabels[tone]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.linkLabelField}
            </label>
            <input
              type="text"
              maxLength={60}
              value={bannerLinkLabel}
              onChange={(e) => setBannerLinkLabel(e.target.value)}
              placeholder={t.announcement.linkLabelPlaceholder}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.linkUrlField}
            </label>
            <input
              type="text"
              maxLength={300}
              value={bannerLinkUrl}
              onChange={(e) => setBannerLinkUrl(e.target.value)}
              placeholder="/practice"
              className="field-input font-mono-tabular text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.expiresLabel}
            </label>
            <input
              type="datetime-local"
              value={bannerExpiresLocal}
              onChange={(e) => setBannerExpiresLocal(e.target.value)}
              className="field-input font-mono-tabular text-sm"
            />
          </div>

          <ToggleSwitch
            checked={bannerDismissible}
            onChange={setBannerDismissible}
            label={t.announcement.dismissibleLabel}
          />
        </div>

        {(bannerTitle.trim() || bannerMessage.trim()) && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
              {t.announcement.livePreviewLabel}
            </div>
            <AnnouncementBanner
              preview
              config={{
                enabled: true,
                title: bannerTitle,
                message: bannerMessage,
                tone: bannerTone,
                link_label: bannerLinkLabel,
                link_url: bannerLinkUrl,
                dismissible: bannerDismissible,
                expires_at: null,
                updated_at: 'preview',
              }}
            />
          </div>
        )}

        {!announcementDbReady && !quizService.isDemo && (
          <div className="rounded-lg bg-[#F7EFE1] text-[#9A6316] px-4 py-2.5 text-xs leading-relaxed">
            {t.announcement.dbLocalNote}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[#1F6B48] font-medium">
            {bannerSavedNotice ? t.announcement.savedNotice : ''}
          </div>
          <button type="submit" disabled={announcementBusy} className="btn-primary text-sm">
            {announcementBusy ? t.app.saving : t.announcement.saveBtn}
          </button>
        </div>
      </form>

      {/* 4. Exam Week Countdown Ribbon */}
      <form onSubmit={handleSubmitCountdown} className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.appearance.countdownCardTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
            {t.appearance.countdownCardLead}
          </p>
        </div>

        <ToggleSwitch
          checked={countdownEnabled}
          disabled={appearanceBusy}
          onChange={setCountdownEnabled}
          label={`${t.appearance.countdownToggleLabel}: ${
            countdownEnabled ? t.adminPro.snowOn : t.adminPro.snowOff
          }`}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.countdownLabelField}
            </label>
            <input
              type="text"
              maxLength={120}
              value={countdownLabel}
              onChange={(e) => setCountdownLabel(e.target.value)}
              placeholder={t.appearance.countdownLabelPlaceholder}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.countdownTargetField}
            </label>
            <input
              type="datetime-local"
              value={countdownTargetLocal}
              onChange={(e) => setCountdownTargetLocal(e.target.value)}
              className="field-input font-mono-tabular text-sm"
            />
          </div>
        </div>

        {countdownPreviewIso && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
              {t.announcement.livePreviewLabel}
            </div>
            <ExamCountdownBar
              preview
              config={{
                ...appearance,
                countdown_enabled: true,
                countdown_label: countdownLabel,
                countdown_target_at: countdownPreviewIso,
              }}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[#1F6B48] font-medium">
            {countdownSaved ? t.appearance.savedNotice : ''}
          </div>
          <button type="submit" disabled={appearanceBusy} className="btn-primary text-sm">
            {appearanceBusy ? t.app.saving : t.app.save}
          </button>
        </div>
      </form>

      {/* 5. Homepage Identity & Department Branding */}
      <form onSubmit={handleSubmitBranding} className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.appearance.brandingCardTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
            {t.appearance.brandingCardLead}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.brandingHomeBadgeLabel}
            </label>
            <input
              type="text"
              maxLength={90}
              value={homeBadge}
              onChange={(e) => setHomeBadge(e.target.value)}
              placeholder={t.home.eyebrow}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.brandingDeptSubtitleLabel}
            </label>
            <input
              type="text"
              maxLength={90}
              value={deptSubtitle}
              onChange={(e) => setDeptSubtitle(e.target.value)}
              placeholder={t.app.subtitle}
              className="field-input text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
            {t.appearance.brandingFooterLabel}
          </label>
          <input
            type="text"
            maxLength={120}
            value={footerNote}
            onChange={(e) => setFooterNote(e.target.value)}
            placeholder={t.home.footerInst}
            className="field-input text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[#1F6B48] font-medium">
            {brandingSaved ? t.appearance.savedNotice : ''}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={appearanceBusy}
              onClick={() => void handleResetBranding()}
              className="btn-ghost text-xs sm:text-sm"
            >
              {t.appearance.brandingResetBtn}
            </button>
            <button type="submit" disabled={appearanceBusy} className="btn-primary text-sm">
              {appearanceBusy ? t.app.saving : t.app.save}
            </button>
          </div>
        </div>
      </form>

      {/* 6. Maintenance / Exam Preparation Mode */}
      <form onSubmit={handleSubmitMaintenance} className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.appearance.maintCardTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
            {t.appearance.maintCardLead}
          </p>
        </div>

        <ToggleSwitch
          checked={maintEnabled}
          disabled={appearanceBusy}
          onChange={setMaintEnabled}
          label={`${t.appearance.maintToggleLabel}: ${
            maintEnabled ? t.adminPro.snowOn : t.adminPro.snowOff
          }`}
          description={t.appearance.maintToggleDesc}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.maintTitleField}
            </label>
            <input
              type="text"
              maxLength={120}
              value={maintTitle}
              onChange={(e) => setMaintTitle(e.target.value)}
              placeholder={t.appearance.maintDefaultTitle}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.maintEtaField}
            </label>
            <input
              type="text"
              maxLength={60}
              value={maintEta}
              onChange={(e) => setMaintEta(e.target.value)}
              placeholder={t.appearance.maintEtaPlaceholder}
              className="field-input text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
            {t.appearance.maintMessageField}
          </label>
          <textarea
            rows={2}
            maxLength={420}
            value={maintMessage}
            onChange={(e) => setMaintMessage(e.target.value)}
            placeholder={t.appearance.maintDefaultMessage}
            className="field-input text-sm"
          />
        </div>

        {!appearanceDbReady && !quizService.isDemo && (
          <div className="rounded-lg bg-[#F7EFE1] text-[#9A6316] px-4 py-2.5 text-xs leading-relaxed">
            {t.appearance.dbLocalNote}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[#1F6B48] font-medium">
            {maintSaved ? t.appearance.savedNotice : ''}
          </div>
          <button
            type="submit"
            disabled={appearanceBusy}
            className={maintEnabled ? 'btn-danger text-sm' : 'btn-primary text-sm'}
          >
            {appearanceBusy ? t.app.saving : t.app.save}
          </button>
        </div>
      </form>
    </div>
  );
};
