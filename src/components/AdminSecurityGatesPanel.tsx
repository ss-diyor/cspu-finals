import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { AdminSecurityGatesState } from '../types/quiz';
import { quizService } from '../services/quizService';
import { buildAdminGateBookmarkUrl } from '../lib/adminSecurity';
import { formatDateTime } from '../lib/format';
import { ToggleSwitch } from './ToggleSwitch';

interface AdminSecurityGatesPanelProps {
  onQuickLockNow?: () => void;
  onPinConfigChanged?: (pinEnabled: boolean, idleLockMinutes: number) => void;
}

export const AdminSecurityGatesPanel: React.FC<AdminSecurityGatesPanelProps> = ({
  onQuickLockNow,
  onPinConfigChanged,
}) => {
  const { t, locale, errorText } = useI18n();
  const [gates, setGates] = useState<AdminSecurityGatesState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // S2 Quick PIN state
  const [pinInput, setPinInput] = useState('');
  const [idleLockMin, setIdleLockMin] = useState<number>(10);

  // S4 Pre-Login Access Key Gate state
  const [gateEnabledDraft, setGateEnabledDraft] = useState<boolean>(false);
  const [gateKeyInput, setGateKeyInput] = useState('');
  const [lastSavedBookmarkUrl, setLastSavedBookmarkUrl] = useState<string>('');
  const [copiedBookmark, setCopiedBookmark] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await quizService.getAdminSecurityGates();
      setGates(res);
      setIdleLockMin(res.idle_lock_minutes);
      setGateEnabledDraft(res.gate_enabled);
      onPinConfigChanged?.(res.pin_enabled, res.idle_lock_minutes);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [errorText, onPinConfigChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  const showSuccess = (text: string) => {
    setError(null);
    setNotice(text);
    window.setTimeout(() => setNotice((curr) => (curr === text ? null : curr)), 3500);
  };

  const resolveGateErr = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'SECURITY_GATES_MIGRATION_REQUIRED') return t.securityGates.errMigrationRequired;
    if (msg === 'DISCORD_MIGRATION_REQUIRED') return t.discord.errMigrationRequired;
    if (msg === 'DISCORD_WEBHOOK_MISSING') return t.securityGates.errDiscordRequired;
    if (msg === 'INVALID_QUICK_PIN') return t.securityGates.errInvalidPin;
    if (msg === 'INVALID_GATE_KEY') return t.securityGates.errInvalidGateKey;
    return errorText(err);
  };

  // S1: Trust current browser for 30 days
  const handleTrustThisDevice = async () => {
    setBusy(true);
    setError(null);
    try {
      await quizService.registerTrustedDevice(undefined, 30);
      await load();
      showSuccess(t.securityGates.trustedAddedNotice);
    } catch (err) {
      setError(resolveGateErr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setBusy(true);
    setError(null);
    try {
      await quizService.revokeTrustedDevice(deviceId);
      await load();
      showSuccess(t.securityGates.trustedRevokedNotice);
    } catch (err) {
      setError(resolveGateErr(err));
    } finally {
      setBusy(false);
    }
  };

  // S2: Save or disable Quick Lock PIN
  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.replace(/[^0-9]/g, '');
    if (clean.length < 4 || clean.length > 6) {
      setError(t.securityGates.errInvalidPin);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await quizService.setAdminQuickPin(clean, idleLockMin);
      setPinInput('');
      onPinConfigChanged?.(res.pin_enabled, res.idle_lock_minutes);
      await load();
      showSuccess(t.securityGates.pinSavedNotice);
    } catch (err) {
      setError(resolveGateErr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePin = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await quizService.setAdminQuickPin(null, idleLockMin);
      setPinInput('');
      onPinConfigChanged?.(res.pin_enabled, res.idle_lock_minutes);
      await load();
      showSuccess(t.securityGates.pinDisabledNotice);
    } catch (err) {
      setError(resolveGateErr(err));
    } finally {
      setBusy(false);
    }
  };

  // S4: Save Pre-Login Access Key Gate
  const handleSaveAccessGate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const cleanKey = gateKeyInput.trim();
      await quizService.setAdminGateKey(gateEnabledDraft, cleanKey || null);
      if (gateEnabledDraft && cleanKey) {
        setLastSavedBookmarkUrl(buildAdminGateBookmarkUrl(cleanKey));
      } else if (!gateEnabledDraft) {
        setLastSavedBookmarkUrl('');
      }
      setGateKeyInput('');
      await load();
      showSuccess(
        gateEnabledDraft ? t.securityGates.gateSavedEnabled : t.securityGates.gateSavedDisabled
      );
    } catch (err) {
      setError(resolveGateErr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyBookmark = () => {
    if (!lastSavedBookmarkUrl) return;
    void navigator.clipboard?.writeText(lastSavedBookmarkUrl);
    setCopiedBookmark(true);
    window.setTimeout(() => setCopiedBookmark(false), 1800);
  };

  // S5: Toggle Discord 1-Click Approval
  const handleToggleDiscordApproval = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await quizService.setAdminDiscordApproval(next);
      await load();
      showSuccess(
        next ? t.securityGates.discordApprovalEnabledNotice : t.securityGates.discordApprovalDisabledNotice
      );
    } catch (err) {
      setError(resolveGateErr(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading || !gates) return null;

  return (
    <section className="sheet rounded-xl p-6 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.securityGates.panelTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
            {t.securityGates.panelLead}
          </p>
        </div>
        {gates.dbReady && !quizService.isDemo && (
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E5F2EC] text-[#1F6B48] shrink-0">
            {t.securityGates.dbSyncedBadge}
          </span>
        )}
      </div>

      {!gates.dbReady && !quizService.isDemo && (
        <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs leading-relaxed">
          {t.securityGates.migrationBanner}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-xs sm:text-sm">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-xl bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-xs sm:text-sm font-medium">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* S1: Trusted Devices (30-day 2FA / Push Bypass) */}
        <div className="surface-subtle rounded-xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D3557]">S1</div>
                <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                  {t.securityGates.s1Title}
                </h3>
              </div>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  gates.current_device_trusted
                    ? 'bg-[#E5F2EC] text-[#1F6B48]'
                    : 'bg-[#EFEDE6] text-[#4E5563]'
                }`}
              >
                {gates.current_device_trusted
                  ? t.securityGates.s1CurrentTrusted
                  : t.securityGates.s1CurrentUntrusted}
              </span>
            </div>

            <p className="text-xs text-[#4E5563] leading-relaxed">{t.securityGates.s1Desc}</p>

            {gates.trusted_devices.length > 0 && (
              <div className="space-y-2 pt-1">
                {gates.trusted_devices.map((dev) => {
                  const isCurrent = dev.id === gates.current_device_id;
                  return (
                    <div
                      key={dev.id}
                      className="rounded-lg bg-[#FFFFFF] px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#181A1F] truncate flex items-center gap-1.5">
                          <span className="truncate">{dev.device_label}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] shrink-0">
                              {t.securityGates.s1ThisBrowserTag}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#767D8A] mt-0.5">
                          {dev.ip_address ? `${dev.ip_address} · ` : ''}
                          {t.securityGates.s1ExpiresLabel}: {formatDateTime(dev.expires_at, locale)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeDevice(dev.id)}
                        className="btn-ghost text-xs py-1 px-2 text-[#9E2A2B] hover:bg-[#F8E8E8] shrink-0"
                      >
                        {t.securityGates.s1RevokeBtn}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {!gates.current_device_trusted && (
            <div className="pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTrustThisDevice()}
                className="btn-primary text-xs sm:text-sm py-2 px-4"
              >
                {t.securityGates.s1TrustCurrentBtn}
              </button>
            </div>
          )}
        </div>

        {/* S2: Quick Lock Screen & 4-6 Digit PIN (Ctrl+L) */}
        <form
          onSubmit={handleSavePin}
          className="surface-subtle rounded-xl p-5 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D3557]">S2</div>
                <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                  {t.securityGates.s2Title}
                </h3>
              </div>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  gates.pin_enabled
                    ? 'bg-[#E5F2EC] text-[#1F6B48]'
                    : 'bg-[#EFEDE6] text-[#4E5563]'
                }`}
              >
                {gates.pin_enabled ? t.app.active : t.app.inactive}
              </span>
            </div>

            <p className="text-xs text-[#4E5563] leading-relaxed">{t.securityGates.s2Desc}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1">
                  {t.securityGates.pinFieldLabel}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder={
                    gates.pin_enabled
                      ? t.securityGates.pinChangePlaceholder
                      : t.securityGates.pinNewPlaceholder
                  }
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1">
                  {t.securityGates.idleLockLabel}
                </label>
                <div className="relative">
                  <select
                    value={idleLockMin}
                    onChange={(e) => setIdleLockMin(Number(e.target.value))}
                    className="field-input bg-[#FFFFFF] text-sm pr-8 cursor-pointer"
                  >
                    <option value={0}>{t.securityGates.idleLockOff}</option>
                    <option value={5}>5 min</option>
                    <option value={10}>10 min</option>
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                  </select>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#767D8A]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busy || pinInput.length < 4}
              className="btn-primary text-xs sm:text-sm py-2 px-4"
            >
              {t.securityGates.s2SavePinBtn}
            </button>
            {gates.pin_enabled && onQuickLockNow && (
              <button
                type="button"
                disabled={busy}
                onClick={onQuickLockNow}
                className="btn-secondary text-xs py-2 px-3"
              >
                {t.securityGates.s2LockNowBtn}
              </button>
            )}
            {gates.pin_enabled && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDisablePin()}
                className="btn-ghost text-xs py-2 px-2.5 text-[#9E2A2B] hover:bg-[#F8E8E8]"
              >
                {t.securityGates.disableBtn}
              </button>
            )}
          </div>
        </form>

        {/* S4: Pre-Login Secret Access Key / Bookmark Gate */}
        <form
          onSubmit={handleSaveAccessGate}
          className="surface-subtle rounded-xl p-5 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D3557]">S4</div>
                <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                  {t.securityGates.s4Title}
                </h3>
              </div>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  gates.gate_enabled
                    ? 'bg-[#E5F2EC] text-[#1F6B48]'
                    : 'bg-[#EFEDE6] text-[#4E5563]'
                }`}
              >
                {gates.gate_enabled ? t.app.active : t.app.inactive}
              </span>
            </div>

            <p className="text-xs text-[#4E5563] leading-relaxed">{t.securityGates.s4Desc}</p>

            <ToggleSwitch
              checked={gateEnabledDraft}
              disabled={busy}
              onChange={setGateEnabledDraft}
              label={t.securityGates.s4ToggleLabel}
            />

            {gateEnabledDraft && (
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563]">
                  {t.securityGates.gateKeyLabel}
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={80}
                  value={gateKeyInput}
                  onChange={(e) => setGateKeyInput(e.target.value)}
                  placeholder={
                    gates.gate_enabled
                      ? t.securityGates.s4KeyKeepPlaceholder
                      : t.securityGates.gateKeyPlaceholder
                  }
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-sm"
                />
              </div>
            )}

            {lastSavedBookmarkUrl && (
              <div className="rounded-lg bg-[#FFFFFF] p-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-[#1F6B48]">
                  {t.securityGates.s4BookmarkReadyLabel}
                </div>
                <div className="flex items-center gap-2">
                  <code className="text-[11px] font-mono-tabular text-[#4E5563] truncate flex-1">
                    {lastSavedBookmarkUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyBookmark}
                    className="btn-secondary text-xs py-1 px-2.5 shrink-0"
                  >
                    {copiedBookmark ? t.app.copied : t.app.copy}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={busy || (gateEnabledDraft && !gates.gate_enabled && gateKeyInput.trim().length < 4)}
              className="btn-primary text-xs sm:text-sm py-2 px-4"
            >
              {t.app.save}
            </button>
          </div>
        </form>

        {/* S5: Discord 1-Click Push Approval */}
        <div className="surface-subtle rounded-xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D3557]">S5</div>
                <h3 className="font-academic text-lg font-semibold text-[#181A1F]">
                  {t.securityGates.s5Title}
                </h3>
              </div>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  gates.discord_approval_required
                    ? 'bg-[#E5F2EC] text-[#1F6B48]'
                    : 'bg-[#EFEDE6] text-[#4E5563]'
                }`}
              >
                {gates.discord_approval_required ? t.app.active : t.app.inactive}
              </span>
            </div>

            <p className="text-xs text-[#4E5563] leading-relaxed">{t.securityGates.s5Desc}</p>

            {!gates.discord_admin_ready && !quizService.isDemo && (
              <div className="rounded-lg bg-[#F7EFE1] text-[#9A6316] px-3 py-2 text-xs leading-relaxed">
                {t.securityGates.errDiscordRequired}
              </div>
            )}
          </div>

          <div className="pt-1">
            <ToggleSwitch
              checked={gates.discord_approval_required}
              disabled={busy || (!gates.discord_admin_ready && !gates.discord_approval_required && !quizService.isDemo)}
              onChange={(next) => void handleToggleDiscordApproval(next)}
              label={t.securityGates.s5ToggleLabel}
              description={t.securityGates.s5ToggleDesc}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
