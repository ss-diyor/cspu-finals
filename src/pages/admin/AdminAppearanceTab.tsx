import React, { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  AnnouncementBannerConfig,
  AnnouncementTone,
  BrandAccentPreset,
  ButtonCapStyle,
  CampusQuickLink,
  DiscordIntegrationConfig,
  SeasonalDensity,
  SeasonalEffectMode,
  SiteAppearanceConfig,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { DEFAULT_DISCORD_CONFIG, isValidDiscordWebhookUrl } from '../../lib/discord';
import {
  BRAND_ACCENT_META,
  normalizeCampusLinks,
  resolveEffectiveButtonCapStyle,
} from '../../lib/siteAppearance';
import { QuestionImage } from '../../components/QuestionImage';
import { AnnouncementBanner } from '../../components/AnnouncementBanner';
import { DiscordIntegrationCard } from '../../components/DiscordIntegrationCard';
import { ExamCountdownBar } from '../../components/ExamCountdownBar';
import {
  ImportantNoticeCard,
  ImportantNoticeModal,
} from '../../components/ImportantNoticeModal';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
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

function padFooterLinks(links: CampusQuickLink[]): CampusQuickLink[] {
  const padded: CampusQuickLink[] = [
    { label: '', url: '' },
    { label: '', url: '' },
    { label: '', url: '' },
  ];
  links.slice(0, 3).forEach((item, idx) => {
    padded[idx] = { label: item.label, url: item.url };
  });
  return padded;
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

  // Identity / Branding & Quick Campus Links draft state
  const [homeBadge, setHomeBadge] = useState<string>(appearance.home_badge_override);
  const [homeHeroTitle, setHomeHeroTitle] = useState<string>(appearance.home_hero_title_override);
  const [homeHeroLead, setHomeHeroLead] = useState<string>(appearance.home_hero_lead_override);
  const [homePosterUrl, setHomePosterUrl] = useState<string>(appearance.home_poster_url);
  const [deptSubtitle, setDeptSubtitle] = useState<string>(appearance.department_subtitle);
  const [footerNote, setFooterNote] = useState<string>(appearance.footer_note_override);
  const [footerLinkRows, setFooterLinkRows] = useState<CampusQuickLink[]>(() =>
    padFooterLinks(appearance.footer_links)
  );
  const [brandingSaved, setBrandingSaved] = useState(false);

  // Important Notice Modal (A2) draft state
  const [noticeModalEnabled, setNoticeModalEnabled] = useState<boolean>(
    appearance.notice_modal_enabled
  );
  const [noticeModalTone, setNoticeModalTone] = useState<AnnouncementTone>(
    appearance.notice_modal_tone
  );
  const [noticeModalTitle, setNoticeModalTitle] = useState<string>(appearance.notice_modal_title);
  const [noticeModalBody, setNoticeModalBody] = useState<string>(appearance.notice_modal_body);
  const [noticeModalAckLabel, setNoticeModalAckLabel] = useState<string>(
    appearance.notice_modal_ack_label
  );
  const [noticeModalLinkLabel, setNoticeModalLinkLabel] = useState<string>(
    appearance.notice_modal_link_label
  );
  const [noticeModalLinkUrl, setNoticeModalLinkUrl] = useState<string>(
    appearance.notice_modal_link_url
  );
  const [noticeModalExpiresLocal, setNoticeModalExpiresLocal] = useState<string>(() =>
    isoToDatetimeLocal(appearance.notice_modal_expires_at)
  );
  const [noticeModalPreviewOpen, setNoticeModalPreviewOpen] = useState<boolean>(false);
  const [noticeModalStatus, setNoticeModalStatus] = useState<'' | 'saved' | 'rebroadcast'>('');

  // Discord integration state (D1, D2, D4)
  const [discordConfig, setDiscordConfig] = useState<DiscordIntegrationConfig>(
    DEFAULT_DISCORD_CONFIG
  );
  const [discordDbReady, setDiscordDbReady] = useState<boolean>(false);
  const [syncBannerToDiscord, setSyncBannerToDiscord] = useState<boolean>(false);
  const [syncModalToDiscord, setSyncModalToDiscord] = useState<boolean>(false);
  const [bannerDiscordBusy, setBannerDiscordBusy] = useState<boolean>(false);
  const [bannerDiscordFeedback, setBannerDiscordFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [modalDiscordBusy, setModalDiscordBusy] = useState<boolean>(false);
  const [modalDiscordFeedback, setModalDiscordFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void quizService
      .getDiscordIntegration()
      .then((res) => {
        if (!active) return;
        setDiscordConfig(res.config);
        setDiscordDbReady(res.dbReady);
        setSyncBannerToDiscord(res.config.sync_banner_default);
        setSyncModalToDiscord(res.config.sync_notice_modal_default);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const hasDiscordAnnouncements =
    discordConfig.enabled && isValidDiscordWebhookUrl(discordConfig.announcements_webhook_url);

  const resolveDiscordErr = (err: unknown): string => {
    const code = err instanceof Error ? err.message : '';
    if (code === 'DISCORD_MIGRATION_REQUIRED') return t.discord.errMigrationRequired;
    if (code === 'DISCORD_WEBHOOK_MISSING') return t.discord.errWebhookMissing;
    if (code === 'DISCORD_INVALID_WEBHOOK_URL') return t.discord.errInvalidUrl;
    if (code === 'PG_NET_NOT_ENABLED') return t.discord.errPgNetDisabled;
    if (code === 'DISCORD_EMPTY_MESSAGE') return t.discord.errEmptyMessage;
    return code || t.discord.errSendFailed;
  };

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
    setHomeHeroTitle(appearance.home_hero_title_override);
    setHomeHeroLead(appearance.home_hero_lead_override);
    setHomePosterUrl(appearance.home_poster_url);
    setDeptSubtitle(appearance.department_subtitle);
    setFooterNote(appearance.footer_note_override);
    setFooterLinkRows(padFooterLinks(appearance.footer_links));
    setNoticeModalEnabled(appearance.notice_modal_enabled);
    setNoticeModalTone(appearance.notice_modal_tone);
    setNoticeModalTitle(appearance.notice_modal_title);
    setNoticeModalBody(appearance.notice_modal_body);
    setNoticeModalAckLabel(appearance.notice_modal_ack_label);
    setNoticeModalLinkLabel(appearance.notice_modal_link_label);
    setNoticeModalLinkUrl(appearance.notice_modal_link_url);
    setNoticeModalExpiresLocal(isoToDatetimeLocal(appearance.notice_modal_expires_at));
    setMaintEnabled(appearance.maintenance_enabled);
    setMaintTitle(appearance.maintenance_title);
    setMaintMessage(appearance.maintenance_message);
    setMaintEta(appearance.maintenance_eta);
  }, [appearance]);

  const toBasePayload = (): Omit<SiteAppearanceConfig, 'updated_at'> => ({
    seasonal_effect: appearance.seasonal_effect,
    seasonal_density: appearance.seasonal_density,
    button_cap_style: appearance.button_cap_style,
    brand_accent: appearance.brand_accent,
    countdown_enabled: appearance.countdown_enabled,
    countdown_label: appearance.countdown_label,
    countdown_target_at: appearance.countdown_target_at,
    home_badge_override: appearance.home_badge_override,
    home_hero_title_override: appearance.home_hero_title_override,
    home_hero_lead_override: appearance.home_hero_lead_override,
    home_poster_url: appearance.home_poster_url,
    department_subtitle: appearance.department_subtitle,
    footer_note_override: appearance.footer_note_override,
    hide_open_tests: appearance.hide_open_tests,
    hide_live_arena: appearance.hide_live_arena,
    footer_links: appearance.footer_links,
    notice_modal_enabled: appearance.notice_modal_enabled,
    notice_modal_tone: appearance.notice_modal_tone,
    notice_modal_title: appearance.notice_modal_title,
    notice_modal_body: appearance.notice_modal_body,
    notice_modal_ack_label: appearance.notice_modal_ack_label,
    notice_modal_link_label: appearance.notice_modal_link_label,
    notice_modal_link_url: appearance.notice_modal_link_url,
    notice_modal_expires_at: appearance.notice_modal_expires_at,
    notice_modal_version: appearance.notice_modal_version,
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

  const handleSelectDensity = async (density: SeasonalDensity) => {
    await onSaveAppearance({
      ...toBasePayload(),
      seasonal_density: density,
    });
  };

  const handleSelectCapStyle = async (capStyle: ButtonCapStyle) => {
    await onSaveAppearance({
      ...toBasePayload(),
      button_cap_style: capStyle,
    });
  };

  const handleSelectAccent = async (accent: BrandAccentPreset) => {
    await onSaveAppearance({
      ...toBasePayload(),
      brand_accent: accent,
    });
  };

  const handleToggleVisibility = async (
    patch: Partial<Pick<SiteAppearanceConfig, 'hide_open_tests' | 'hide_live_arena'>>
  ) => {
    await onSaveAppearance({
      ...toBasePayload(),
      ...patch,
    });
  };

  type StudioPresetId = 'winter' | 'spring' | 'autumn' | 'exam_day';

  const handleApplyStudioPreset = async (preset: StudioPresetId) => {
    if (preset === 'winter') {
      onToggleSnowCaps(true);
      await onSaveAppearance({
        ...toBasePayload(),
        brand_accent: 'navy',
        seasonal_effect: 'snow',
        seasonal_density: 'balanced',
        button_cap_style: 'snow',
        hide_open_tests: false,
        hide_live_arena: false,
      });
    } else if (preset === 'spring') {
      onToggleSnowCaps(true);
      await onSaveAppearance({
        ...toBasePayload(),
        brand_accent: 'emerald',
        seasonal_effect: 'spring',
        seasonal_density: 'balanced',
        button_cap_style: 'spring',
        hide_open_tests: false,
        hide_live_arena: false,
      });
    } else if (preset === 'autumn') {
      onToggleSnowCaps(true);
      await onSaveAppearance({
        ...toBasePayload(),
        brand_accent: 'burgundy',
        seasonal_effect: 'autumn',
        seasonal_density: 'balanced',
        button_cap_style: 'autumn',
        hide_open_tests: false,
        hide_live_arena: false,
      });
    } else {
      onToggleSnowCaps(false);
      await onSaveAppearance({
        ...toBasePayload(),
        brand_accent: 'slate',
        seasonal_effect: 'none',
        hide_open_tests: true,
        hide_live_arena: true,
      });
    }
  };

  const pushBannerToDiscord = async () => {
    const cleanTitle = bannerTitle.trim();
    const cleanMsg = bannerMessage.trim();
    if (!cleanTitle && !cleanMsg) return;
    setBannerDiscordBusy(true);
    setBannerDiscordFeedback(null);
    try {
      const res = await quizService.sendDiscordNotification({
        channel: 'announcements',
        tone: bannerTone,
        badge: t.discord.bannerEmbedBadge,
        title: cleanTitle || t.announcement.cardTitle,
        description: cleanMsg || cleanTitle,
        link_label: bannerLinkLabel.trim() || undefined,
        link_url: bannerLinkUrl.trim() || undefined,
        footer: t.discord.embedFooter,
      });
      setBannerDiscordFeedback({
        kind: 'success',
        text: res.mode === 'demo' ? t.discord.pushedDemo : t.discord.pushedSuccess,
      });
    } catch (err) {
      setBannerDiscordFeedback({ kind: 'error', text: resolveDiscordErr(err) });
    } finally {
      setBannerDiscordBusy(false);
    }
  };

  const pushNoticeModalToDiscord = async () => {
    const cleanTitle = noticeModalTitle.trim();
    const cleanBody = noticeModalBody.trim();
    if (!cleanTitle && !cleanBody) return;
    setModalDiscordBusy(true);
    setModalDiscordFeedback(null);
    try {
      const res = await quizService.sendDiscordNotification({
        channel: 'announcements',
        tone: noticeModalTone,
        badge: t.discord.modalEmbedBadge,
        title: cleanTitle || t.appearance.noticeModalDefaultTitle,
        description: cleanBody || cleanTitle,
        link_label: noticeModalLinkLabel.trim() || undefined,
        link_url: noticeModalLinkUrl.trim() || undefined,
        footer: t.discord.embedFooter,
      });
      setModalDiscordFeedback({
        kind: 'success',
        text: res.mode === 'demo' ? t.discord.pushedDemo : t.discord.pushedSuccess,
      });
    } catch (err) {
      setModalDiscordFeedback({ kind: 'error', text: resolveDiscordErr(err) });
    } finally {
      setModalDiscordBusy(false);
    }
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
    if (
      hasDiscordAnnouncements &&
      syncBannerToDiscord &&
      bannerEnabled &&
      (bannerTitle.trim() || bannerMessage.trim())
    ) {
      await pushBannerToDiscord();
    }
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
      home_hero_title_override: homeHeroTitle.trim(),
      home_hero_lead_override: homeHeroLead.trim(),
      home_poster_url: homePosterUrl.trim(),
      department_subtitle: deptSubtitle.trim(),
      footer_note_override: footerNote.trim(),
      footer_links: normalizeCampusLinks(footerLinkRows),
    });
    setBrandingSaved(true);
    window.setTimeout(() => setBrandingSaved(false), 2600);
  };

  const handleResetBranding = async () => {
    setHomeBadge('');
    setHomeHeroTitle('');
    setHomeHeroLead('');
    setHomePosterUrl('');
    setDeptSubtitle('');
    setFooterNote('');
    setFooterLinkRows(padFooterLinks([]));
    await onSaveAppearance({
      ...toBasePayload(),
      home_badge_override: '',
      home_hero_title_override: '',
      home_hero_lead_override: '',
      home_poster_url: '',
      department_subtitle: '',
      footer_note_override: '',
      footer_links: [],
    });
    setBrandingSaved(true);
    window.setTimeout(() => setBrandingSaved(false), 2600);
  };

  const handleSubmitMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    const wasEnabled = appearance.maintenance_enabled;
    await onSaveAppearance({
      ...toBasePayload(),
      maintenance_enabled: maintEnabled,
      maintenance_title: maintTitle.trim(),
      maintenance_message: maintMessage.trim(),
      maintenance_eta: maintEta.trim(),
    });
    if (wasEnabled !== maintEnabled) {
      void quizService.logAdminAction({
        category: 'security',
        action: maintEnabled ? 'maintenance_enabled' : 'maintenance_disabled',
        targetType: 'site_appearance',
        targetLabel: maintTitle.trim() || t.appearance.maintDefaultTitle,
      });
    }
    setMaintSaved(true);
    window.setTimeout(() => setMaintSaved(false), 2600);
  };

  const handleSubmitNoticeModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const expiresIso = noticeModalExpiresLocal
      ? new Date(noticeModalExpiresLocal).toISOString()
      : null;
    const validExpires = expiresIso && !Number.isNaN(Date.parse(expiresIso)) ? expiresIso : null;
    const cleanTitle = noticeModalTitle.trim();
    const cleanBody = noticeModalBody.trim();
    const cleanAck = noticeModalAckLabel.trim();
    const cleanLinkLabel = noticeModalLinkLabel.trim();
    const cleanLinkUrl = noticeModalLinkUrl.trim();

    const contentChanged =
      cleanTitle !== appearance.notice_modal_title.trim() ||
      cleanBody !== appearance.notice_modal_body.trim() ||
      noticeModalTone !== appearance.notice_modal_tone ||
      cleanAck !== appearance.notice_modal_ack_label.trim() ||
      cleanLinkLabel !== appearance.notice_modal_link_label.trim() ||
      cleanLinkUrl !== appearance.notice_modal_link_url.trim() ||
      validExpires !== (appearance.notice_modal_expires_at ?? null) ||
      (noticeModalEnabled && !appearance.notice_modal_enabled) ||
      !appearance.notice_modal_version.trim();

    const nextVersion = contentChanged
      ? new Date().toISOString()
      : appearance.notice_modal_version;

    await onSaveAppearance({
      ...toBasePayload(),
      notice_modal_enabled: noticeModalEnabled,
      notice_modal_tone: noticeModalTone,
      notice_modal_title: cleanTitle,
      notice_modal_body: cleanBody,
      notice_modal_ack_label: cleanAck,
      notice_modal_link_label: cleanLinkLabel,
      notice_modal_link_url: cleanLinkUrl,
      notice_modal_expires_at: validExpires,
      notice_modal_version: nextVersion,
    });
    setNoticeModalStatus('saved');
    window.setTimeout(() => setNoticeModalStatus(''), 2800);
    if (
      hasDiscordAnnouncements &&
      syncModalToDiscord &&
      noticeModalEnabled &&
      (cleanTitle || cleanBody)
    ) {
      await pushNoticeModalToDiscord();
    }
  };

  const handleRebroadcastNoticeModal = async () => {
    const expiresIso = noticeModalExpiresLocal
      ? new Date(noticeModalExpiresLocal).toISOString()
      : null;
    const validExpires = expiresIso && !Number.isNaN(Date.parse(expiresIso)) ? expiresIso : null;

    await onSaveAppearance({
      ...toBasePayload(),
      notice_modal_enabled: true,
      notice_modal_tone: noticeModalTone,
      notice_modal_title: noticeModalTitle.trim(),
      notice_modal_body: noticeModalBody.trim(),
      notice_modal_ack_label: noticeModalAckLabel.trim(),
      notice_modal_link_label: noticeModalLinkLabel.trim(),
      notice_modal_link_url: noticeModalLinkUrl.trim(),
      notice_modal_expires_at: validExpires,
      notice_modal_version: new Date().toISOString(),
    });
    setNoticeModalEnabled(true);
    setNoticeModalStatus('rebroadcast');
    window.setTimeout(() => setNoticeModalStatus(''), 3000);
    if (
      hasDiscordAnnouncements &&
      syncModalToDiscord &&
      (noticeModalTitle.trim() || noticeModalBody.trim())
    ) {
      await pushNoticeModalToDiscord();
    }
  };

  const updateFooterRow = (idx: number, field: 'label' | 'url', value: string) => {
    setFooterLinkRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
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

  const capStyleOptions: Array<{ id: ButtonCapStyle; label: string }> = [
    { id: 'auto', label: t.appearance.capStyleAuto },
    { id: 'snow', label: t.appearance.capStyleSnow },
    { id: 'spring', label: t.appearance.capStyleSpring },
    { id: 'autumn', label: t.appearance.capStyleAutumn },
    { id: 'celebration', label: t.appearance.capStyleCelebration },
  ];

  const accentOptions: Array<{ id: BrandAccentPreset; label: string; desc: string }> = [
    { id: 'navy', label: t.appearance.accentNavy, desc: t.appearance.accentNavyDesc },
    { id: 'emerald', label: t.appearance.accentEmerald, desc: t.appearance.accentEmeraldDesc },
    { id: 'burgundy', label: t.appearance.accentBurgundy, desc: t.appearance.accentBurgundyDesc },
    { id: 'slate', label: t.appearance.accentSlate, desc: t.appearance.accentSlateDesc },
  ];

  const effectivePreviewCapStyle = resolveEffectiveButtonCapStyle(
    appearance.button_cap_style,
    appearance.seasonal_effect
  );

  const isExamFocusActive = appearance.hide_open_tests && appearance.hide_live_arena;

  const countdownPreviewIso = countdownTargetLocal
    ? (() => {
        const iso = new Date(countdownTargetLocal).toISOString();
        return Number.isNaN(Date.parse(iso)) ? null : iso;
      })()
    : null;

  const noticeModalPreviewExpiresIso = noticeModalExpiresLocal
    ? (() => {
        const iso = new Date(noticeModalExpiresLocal).toISOString();
        return Number.isNaN(Date.parse(iso)) ? null : iso;
      })()
    : null;

  const noticeModalPreviewConfig: SiteAppearanceConfig = {
    ...appearance,
    notice_modal_enabled: true,
    notice_modal_tone: noticeModalTone,
    notice_modal_title: noticeModalTitle,
    notice_modal_body: noticeModalBody,
    notice_modal_ack_label: noticeModalAckLabel,
    notice_modal_link_label: noticeModalLinkLabel,
    notice_modal_link_url: noticeModalLinkUrl,
    notice_modal_expires_at: noticeModalPreviewExpiresIso,
    notice_modal_version: 'preview',
  };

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
            onClick={() => {
              void onSaveAppearance({
                ...toBasePayload(),
                maintenance_enabled: false,
              }).then(() => {
                void quizService.logAdminAction({
                  category: 'security',
                  action: 'maintenance_disabled',
                  targetType: 'site_appearance',
                  targetLabel: appearance.maintenance_title.trim() || t.appearance.maintDefaultTitle,
                });
              });
            }}
            className="btn-secondary text-xs py-1.5 px-3 shrink-0"
          >
            {t.appearance.maintDisableNowBtn}
          </button>
        </div>
      )}

      {/* 0. One-Click Studio Presets (A1) */}
      <section className="sheet rounded-xl p-6 sm:p-8 space-y-4">
        <div className="space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.appearance.presetsCardTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
            {t.appearance.presetsCardLead}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              {
                id: 'winter' as const,
                title: t.appearance.presetWinter,
                desc: t.appearance.presetWinterDesc,
                color: '#1D3557',
                iconMode: 'snow' as const,
                matched:
                  appearance.brand_accent === 'navy' &&
                  appearance.seasonal_effect === 'snow' &&
                  snowCapsEnabled &&
                  !appearance.hide_open_tests,
              },
              {
                id: 'spring' as const,
                title: t.appearance.presetSpring,
                desc: t.appearance.presetSpringDesc,
                color: '#1B5E4B',
                iconMode: 'spring' as const,
                matched:
                  appearance.brand_accent === 'emerald' &&
                  appearance.seasonal_effect === 'spring' &&
                  snowCapsEnabled,
              },
              {
                id: 'autumn' as const,
                title: t.appearance.presetAutumn,
                desc: t.appearance.presetAutumnDesc,
                color: '#6E2334',
                iconMode: 'autumn' as const,
                matched:
                  appearance.brand_accent === 'burgundy' &&
                  appearance.seasonal_effect === 'autumn' &&
                  snowCapsEnabled,
              },
              {
                id: 'exam_day' as const,
                title: t.appearance.presetExamDay,
                desc: t.appearance.presetExamDayDesc,
                color: '#2D3A4B',
                iconMode: 'none' as const,
                matched:
                  appearance.brand_accent === 'slate' &&
                  appearance.seasonal_effect === 'none' &&
                  !snowCapsEnabled &&
                  appearance.hide_open_tests &&
                  appearance.hide_live_arena,
              },
            ]
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={appearanceBusy || snowCapsBusy}
              onClick={() => void handleApplyStudioPreset(preset.id)}
              className={`text-left rounded-xl p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                preset.matched
                  ? 'bg-[#E7EEF6] shadow-sm'
                  : 'bg-[#F6F5F0] hover:bg-[#EFEDE6]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#FFFFFF] shrink-0"
                  style={{ backgroundColor: preset.color }}
                >
                  <SeasonalEffectIcon mode={preset.iconMode} className="w-4 h-4" />
                </span>
                {preset.matched && (
                  <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#1D3557] text-[#FFFFFF]">
                    {t.app.active}
                  </span>
                )}
              </div>
              <div>
                <div className="text-sm font-semibold text-[#181A1F]">{preset.title}</div>
                <div className="text-xs text-[#767D8A] mt-0.5 leading-snug">{preset.desc}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 1. Seasonal Atmosphere, Density & Seasonal Button Caps */}
      <section className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.appearance.seasonalCardTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl leading-relaxed">
              {t.appearance.seasonalCardLead}
            </p>
          </div>

          {/* Effect Density Control (#5) */}
          <div className="space-y-1.5 shrink-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
              {t.appearance.densityLabel}
            </div>
            <LiquidSegmentedControl<SeasonalDensity>
              value={appearance.seasonal_density}
              onChange={(val) => void handleSelectDensity(val)}
              options={[
                { value: 'calm', label: t.appearance.densityCalm },
                { value: 'balanced', label: t.appearance.densityBalanced },
                { value: 'festive', label: t.appearance.densityFestive },
              ]}
              className="inline-flex gap-1"
              itemClassName="px-3 py-1.5 text-xs font-semibold"
            />
          </div>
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

        {/* Independent Seasonal Button Caps Control + Style Picker (#4) + Live Preview */}
        <div className="surface-subtle rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="inline-flex items-center gap-2 mb-1.5">
                <SnowCapIcon className="w-4 h-4 text-[#1D3557] shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#4E5563]">
                  {t.appearance.capStyleHeading}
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
                styleOverride={effectivePreviewCapStyle}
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

          {/* Seasonal Button Cap Style Pills */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
              {t.appearance.capStyleLabel}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {capStyleOptions.map((item) => {
                const active = appearance.button_cap_style === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={appearanceBusy}
                    onClick={() => void handleSelectCapStyle(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] text-[#4E5563] hover:text-[#181A1F]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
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

      {/* 3. Homepage Exam Focus Mode / Modules Visibility (#3) */}
      <section className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.appearance.focusCardTitle}
              </h2>
              {isExamFocusActive && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E7EEF6] text-[#1D3557]">
                  {t.appearance.focusActiveBadge}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">
              {t.appearance.focusCardLead}
            </p>
          </div>

          <button
            type="button"
            disabled={appearanceBusy}
            onClick={() =>
              void handleToggleVisibility({
                hide_open_tests: !isExamFocusActive,
                hide_live_arena: !isExamFocusActive,
              })
            }
            className={isExamFocusActive ? 'btn-secondary text-xs sm:text-sm shrink-0' : 'btn-primary text-xs sm:text-sm shrink-0'}
          >
            {isExamFocusActive ? t.appearance.focusDisableAllBtn : t.appearance.focusEnableAllBtn}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="surface-subtle rounded-xl p-4">
            <ToggleSwitch
              checked={appearance.hide_open_tests}
              disabled={appearanceBusy}
              onChange={(checked) => void handleToggleVisibility({ hide_open_tests: checked })}
              label={t.appearance.focusHideOpenLabel}
              description={t.appearance.focusHideOpenDesc}
            />
          </div>
          <div className="surface-subtle rounded-xl p-4">
            <ToggleSwitch
              checked={appearance.hide_live_arena}
              disabled={appearanceBusy}
              onChange={(checked) => void handleToggleVisibility({ hide_live_arena: checked })}
              label={t.appearance.focusHideLiveLabel}
              description={t.appearance.focusHideLiveDesc}
            />
          </div>
        </div>
      </section>

      {/* 4. Global Site-Wide Announcement Banner */}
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

        {hasDiscordAnnouncements && (
          <div className="surface-subtle rounded-xl px-4 py-3">
            <ToggleSwitch
              checked={syncBannerToDiscord}
              disabled={announcementBusy || bannerDiscordBusy}
              onChange={setSyncBannerToDiscord}
              label={t.discord.syncOnSaveLabel}
              description={t.discord.syncOnSaveBannerDesc}
            />
          </div>
        )}

        {bannerDiscordFeedback && (
          <div
            role={bannerDiscordFeedback.kind === 'error' ? 'alert' : 'status'}
            className={`rounded-xl px-4 py-2.5 text-xs font-medium ${
              bannerDiscordFeedback.kind === 'error'
                ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                : 'bg-[#E5F2EC] text-[#1F6B48]'
            }`}
          >
            {bannerDiscordFeedback.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[#1F6B48] font-medium">
            {bannerSavedNotice ? t.announcement.savedNotice : ''}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasDiscordAnnouncements && (bannerTitle.trim() || bannerMessage.trim()) && (
              <button
                type="button"
                disabled={announcementBusy || bannerDiscordBusy}
                onClick={() => void pushBannerToDiscord()}
                className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
              >
                {bannerDiscordBusy ? t.discord.sendingBtn : t.discord.sendNowBtn}
              </button>
            )}
            <button type="submit" disabled={announcementBusy} className="btn-primary text-sm">
              {announcementBusy ? t.app.saving : t.announcement.saveBtn}
            </button>
          </div>
        </div>
      </form>

      {/* 4b. Important Notice Official Modal Popup (A2) */}
      <form onSubmit={handleSubmitNoticeModal} className="sheet rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.appearance.noticeModalCardTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
              {t.appearance.noticeModalCardLead}
            </p>
          </div>

          {appearance.notice_modal_enabled && (
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E5F2EC] text-[#1F6B48] shrink-0">
              {t.announcement.statusActive}
            </span>
          )}
        </div>

        <ToggleSwitch
          checked={noticeModalEnabled}
          disabled={appearanceBusy}
          onChange={setNoticeModalEnabled}
          label={`${t.appearance.noticeModalToggleLabel}: ${
            noticeModalEnabled ? t.adminPro.snowOn : t.adminPro.snowOff
          }`}
          description={t.appearance.noticeModalToggleDesc}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.noticeModalTitleField}
            </label>
            <input
              type="text"
              maxLength={120}
              value={noticeModalTitle}
              onChange={(e) => setNoticeModalTitle(e.target.value)}
              placeholder={t.appearance.noticeModalTitlePlaceholder}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.toneLabel}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['info', 'warning', 'urgent', 'success'] as AnnouncementTone[]).map((tone) => {
                const active = noticeModalTone === tone;
                const toneLabels: Record<AnnouncementTone, string> = {
                  info: t.announcement.toneInfo,
                  warning: t.announcement.toneWarning,
                  urgent: t.announcement.toneUrgent,
                  success: t.announcement.toneSuccess,
                };
                return (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setNoticeModalTone(tone)}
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
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
            {t.appearance.noticeModalBodyField}
          </label>
          <textarea
            rows={4}
            maxLength={1200}
            value={noticeModalBody}
            onChange={(e) => setNoticeModalBody(e.target.value)}
            placeholder={t.appearance.noticeModalBodyPlaceholder}
            className="field-input text-sm leading-relaxed"
          />
          <p className="text-[11px] text-[#767D8A] mt-1.5 leading-relaxed">
            {t.appearance.noticeModalBulletHint}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.noticeModalAckField}
            </label>
            <input
              type="text"
              maxLength={48}
              value={noticeModalAckLabel}
              onChange={(e) => setNoticeModalAckLabel(e.target.value)}
              placeholder={t.appearance.noticeModalDefaultAck}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.expiresLabel}
            </label>
            <input
              type="datetime-local"
              value={noticeModalExpiresLocal}
              onChange={(e) => setNoticeModalExpiresLocal(e.target.value)}
              className="field-input font-mono-tabular text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.announcement.linkLabelField}
            </label>
            <input
              type="text"
              maxLength={60}
              value={noticeModalLinkLabel}
              onChange={(e) => setNoticeModalLinkLabel(e.target.value)}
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
              value={noticeModalLinkUrl}
              onChange={(e) => setNoticeModalLinkUrl(e.target.value)}
              placeholder="/practice"
              className="field-input font-mono-tabular text-sm"
            />
          </div>
        </div>

        {(noticeModalTitle.trim() || noticeModalBody.trim()) && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                {t.announcement.livePreviewLabel}
              </div>
              <button
                type="button"
                onClick={() => setNoticeModalPreviewOpen(true)}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                {t.appearance.noticeModalTestPopupBtn}
              </button>
            </div>
            <div className="surface-subtle rounded-xl p-4 sm:p-6 flex justify-center">
              <ImportantNoticeCard
                config={noticeModalPreviewConfig}
                preview
                inlinePreview
                onAcknowledge={() => undefined}
              />
            </div>
          </div>
        )}

        {hasDiscordAnnouncements && (
          <div className="surface-subtle rounded-xl px-4 py-3">
            <ToggleSwitch
              checked={syncModalToDiscord}
              disabled={appearanceBusy || modalDiscordBusy}
              onChange={setSyncModalToDiscord}
              label={t.discord.syncOnSaveLabel}
              description={t.discord.syncOnSaveModalDesc}
            />
          </div>
        )}

        {modalDiscordFeedback && (
          <div
            role={modalDiscordFeedback.kind === 'error' ? 'alert' : 'status'}
            className={`rounded-xl px-4 py-2.5 text-xs font-medium ${
              modalDiscordFeedback.kind === 'error'
                ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                : 'bg-[#E5F2EC] text-[#1F6B48]'
            }`}
          >
            {modalDiscordFeedback.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[#1F6B48] font-medium">
            {noticeModalStatus === 'rebroadcast'
              ? t.appearance.noticeModalRebroadcastDone
              : noticeModalStatus === 'saved'
                ? t.appearance.savedNotice
                : ''}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasDiscordAnnouncements && (noticeModalTitle.trim() || noticeModalBody.trim()) && (
              <button
                type="button"
                disabled={appearanceBusy || modalDiscordBusy}
                onClick={() => void pushNoticeModalToDiscord()}
                className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
              >
                {modalDiscordBusy ? t.discord.sendingBtn : t.discord.sendNowBtn}
              </button>
            )}
            {(noticeModalTitle.trim() || noticeModalBody.trim()) && (
              <button
                type="button"
                disabled={appearanceBusy}
                onClick={() => void handleRebroadcastNoticeModal()}
                className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
              >
                {t.appearance.noticeModalRebroadcastBtn}
              </button>
            )}
            <button type="submit" disabled={appearanceBusy} className="btn-primary text-sm">
              {appearanceBusy ? t.app.saving : t.app.save}
            </button>
          </div>
        </div>
      </form>

      {noticeModalPreviewOpen && (
        <ImportantNoticeModal
          config={noticeModalPreviewConfig}
          preview
          onPreviewClose={() => setNoticeModalPreviewOpen(false)}
        />
      )}

      {/* 4c. Discord Webhook Integration (D1 Contact, D2 Security & Audit, D4 Announcements) */}
      <DiscordIntegrationCard
        config={discordConfig}
        dbReady={discordDbReady}
        onConfigUpdated={(next, ready) => {
          setDiscordConfig(next);
          setDiscordDbReady(ready);
          setSyncBannerToDiscord(next.sync_banner_default);
          setSyncModalToDiscord(next.sync_notice_modal_default);
        }}
      />

      {/* 5. Exam Week Countdown Ribbon */}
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

      {/* 6. Homepage Identity, Department Branding & Quick Campus Links (#6) */}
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

        {/* Hero Headline, Description & Optional Poster Image (A4) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.brandingHeroTitleLabel}
            </label>
            <input
              type="text"
              maxLength={140}
              value={homeHeroTitle}
              onChange={(e) => setHomeHeroTitle(e.target.value)}
              placeholder={`${t.home.heroTitleBefore}${t.home.heroTitleEm}${t.home.heroTitleAfter}`}
              className="field-input text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.appearance.brandingPosterUrlLabel}
            </label>
            <input
              type="url"
              maxLength={500}
              value={homePosterUrl}
              onChange={(e) => setHomePosterUrl(e.target.value)}
              placeholder={t.appearance.brandingPosterUrlPlaceholder}
              className="field-input font-mono-tabular text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
            {t.appearance.brandingHeroLeadLabel}
          </label>
          <textarea
            rows={2}
            maxLength={320}
            value={homeHeroLead}
            onChange={(e) => setHomeHeroLead(e.target.value)}
            placeholder={t.home.heroLead}
            className="field-input text-sm"
          />
        </div>

        {homePosterUrl.trim() && (
          <div className="surface-subtle rounded-xl p-3.5 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
              {t.appearance.brandingPosterPreview}
            </div>
            <QuestionImage
              url={homePosterUrl}
              maxHeightClass="max-h-48"
              showErrorState
            />
          </div>
        )}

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

        {/* Quick Campus Links in Footer (up to 3) */}
        <div className="surface-subtle rounded-xl p-4 sm:p-5 space-y-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#181A1F]">
              {t.appearance.footerLinksTitle}
            </div>
            <p className="text-xs text-[#767D8A] mt-0.5 leading-relaxed">
              {t.appearance.footerLinksDesc}
            </p>
          </div>

          <div className="space-y-2.5">
            {footerLinkRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1.6fr_auto] gap-2 items-center">
                <input
                  type="text"
                  maxLength={48}
                  value={row.label}
                  onChange={(e) => updateFooterRow(idx, 'label', e.target.value)}
                  placeholder={t.appearance.footerLinkLabelPlaceholder.replace('{n}', String(idx + 1))}
                  className="field-input bg-[#FFFFFF] text-xs sm:text-sm py-2"
                />
                <input
                  type="text"
                  maxLength={300}
                  value={row.url}
                  onChange={(e) => updateFooterRow(idx, 'url', e.target.value)}
                  placeholder="https://student.cspu.uz"
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-xs sm:text-sm py-2"
                />
                <button
                  type="button"
                  disabled={!row.label && !row.url}
                  onClick={() => {
                    updateFooterRow(idx, 'label', '');
                    updateFooterRow(idx, 'url', '');
                  }}
                  className="btn-ghost text-xs py-2 px-2.5 text-[#767D8A] hover:text-[#9E2A2B] disabled:opacity-35"
                >
                  {t.appearance.footerLinkClearBtn}
                </button>
              </div>
            ))}
          </div>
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

      {/* 7. Maintenance / Exam Preparation Mode */}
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
