import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  AdminMfaEnrollment,
  AdminMfaFactor,
  AdminSecurityStatus,
  AdminUser,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import {
  ADMIN_IDLE_MINUTES,
  HAS_CUSTOM_ADMIN_PATH,
  isEphemeralAdminSession,
} from '../../lib/adminSecurity';
import { formatDateTime } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';
import { AdminAuditLogPanel } from '../../components/AdminAuditLogPanel';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { SnowflakeIcon } from '../../components/SnowfallOverlay';

interface AdminSecurityTabProps {
  adminUser: AdminUser;
  onSignedOut: () => void;
  snowfallEnabled: boolean;
  snowfallDbReady: boolean;
  snowfallBusy: boolean;
  onToggleSnowfall: (next: boolean) => void;
}

export const AdminSecurityTab: React.FC<AdminSecurityTabProps> = ({
  adminUser,
  onSignedOut,
  snowfallEnabled,
  snowfallDbReady,
  snowfallBusy,
  onToggleSnowfall,
}) => {
  const { t, locale, errorText } = useI18n();
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<AdminSecurityStatus | null>(null);
  const [factors, setFactors] = useState<AdminMfaFactor[]>([]);
  const [enrollment, setEnrollment] = useState<AdminMfaEnrollment | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [st, f] = await Promise.all([
        quizService.getAdminSecurityStatus(),
        quizService.listAdminMfaFactors(),
      ]);
      setStatus(st);
      setFactors(f);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  const verifiedFactors = factors.filter((f) => f.status === 'verified');
  const mfaActive = verifiedFactors.length > 0;
  const ephemeral = isEphemeralAdminSession();

  const handleStartEnroll = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const data = await quizService.enrollAdminMfa('CSPU Finals Admin');
      setEnrollment(data);
      setTotpCode('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleActivateMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await quizService.verifyAdminMfa(enrollment.factorId, totpCode);
      setEnrollment(null);
      setTotpCode('');
      setNotice(t.admin.secMfaEnabledSuccess);
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDisableFactor = async (factorId: string) => {
    if (!window.confirm(t.admin.secMfaConfirmDisable)) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await quizService.unenrollAdminMfa(factorId);
      setNotice(t.admin.secMfaDisabledSuccess);
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopySecret = async () => {
    if (!enrollment) return;
    try {
      await navigator.clipboard.writeText(enrollment.secret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const handleSignOutAll = async () => {
    setBusy(true);
    try {
      await quizService.signOutAdmin('global');
      onSignedOut();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="sheet rounded-lg p-12">
        <BrandLoader size="sm" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
          {t.admin.securityTitle}
        </h1>
        <p className="text-sm text-[#4E5563] mt-1">{t.admin.securityLead}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-md bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-sm font-medium">
          {notice}
        </div>
      )}

      {/* Status Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sheet rounded-lg p-5 space-y-2">
          <div className="text-xs uppercase tracking-wider text-[#767D8A] font-medium">
            {t.admin.secStatusWhitelist}
          </div>
          <div
            className={`inline-block px-2.5 py-1 rounded text-xs font-semibold ${
              status?.strict_migration_ready
                ? 'bg-[#E5F2EC] text-[#1F6B48]'
                : 'bg-[#F7EFE1] text-[#9A6316]'
            }`}
          >
            {status?.strict_migration_ready
              ? t.admin.secStatusStrictOk
              : t.admin.secStatusMigrationPending}
          </div>
          <div className="text-xs text-[#4E5563]">
            {t.admin.secAdminsCount}:{' '}
            <span className="font-mono-tabular font-semibold text-[#181A1F]">
              {status?.total_admins ?? 1}
            </span>
          </div>
        </div>

        <div className="sheet rounded-lg p-5 space-y-2">
          <div className="text-xs uppercase tracking-wider text-[#767D8A] font-medium">
            {t.admin.secStatusPath}
          </div>
          <div
            className={`inline-block px-2.5 py-1 rounded text-xs font-semibold ${
              HAS_CUSTOM_ADMIN_PATH
                ? 'bg-[#E5F2EC] text-[#1F6B48]'
                : 'bg-[#F7EFE1] text-[#9A6316]'
            }`}
          >
            {HAS_CUSTOM_ADMIN_PATH ? t.admin.secStatusPathCustom : t.admin.secStatusPathDefault}
          </div>
          <div className="text-xs text-[#4E5563] truncate">{adminUser.email}</div>
        </div>

        <div className="sheet rounded-lg p-5 space-y-2">
          <div className="text-xs uppercase tracking-wider text-[#767D8A] font-medium">
            {t.admin.secStatusMfa}
          </div>
          <div
            className={`inline-block px-2.5 py-1 rounded text-xs font-semibold ${
              mfaActive ? 'bg-[#E5F2EC] text-[#1F6B48]' : 'bg-[#F7EFE1] text-[#9A6316]'
            }`}
          >
            {mfaActive ? t.admin.secStatusMfaActive : t.admin.secStatusMfaOff}
          </div>
          <div className="text-xs text-[#4E5563] font-mono-tabular">
            AAL: {(status?.aal ?? adminUser.aal ?? 'aal1').toUpperCase()}
          </div>
        </div>

        <div className="sheet rounded-lg p-5 space-y-2">
          <div className="text-xs uppercase tracking-wider text-[#767D8A] font-medium">
            {t.admin.secStatusSession}
          </div>
          <div className="inline-block px-2.5 py-1 rounded text-xs font-semibold bg-[#E7EEF6] text-[#1D3557]">
            {ephemeral
              ? t.admin.secStatusSessionEphemeral
              : t.admin.secStatusSessionPersistent.replace(
                  '{minutes}',
                  String(ADMIN_IDLE_MINUTES)
                )}
          </div>
        </div>
      </div>

      {/* 2FA (TOTP) Management Card */}
      <div className="sheet rounded-lg p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.admin.secMfaSectionTitle}
            </h2>
            <p className="text-sm text-[#4E5563] leading-relaxed">{t.admin.secMfaSectionDesc}</p>
          </div>
          {!mfaActive && !enrollment && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStartEnroll()}
              className="btn-primary text-sm"
            >
              {t.admin.secMfaEnableBtn}
            </button>
          )}
        </div>

        {mfaActive && (
          <div className="space-y-3">
            {verifiedFactors.map((factor) => (
              <div
                key={factor.id}
                className="surface-subtle rounded-lg px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#E5F2EC] text-[#1F6B48] text-xs font-semibold">
                      {t.admin.secStatusMfaActive}
                    </span>
                    <span className="text-sm font-medium text-[#181A1F]">
                      {factor.friendly_name || t.admin.secMfaEnrolledBadge}
                    </span>
                  </div>
                  <div className="text-xs text-[#767D8A]">
                    {formatDateTime(factor.created_at, locale)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisableFactor(factor.id)}
                  className="btn-danger text-xs py-2 px-3"
                >
                  {t.admin.secMfaDisableBtn}
                </button>
              </div>
            ))}
          </div>
        )}

        {enrollment && (
          <form onSubmit={handleActivateMfa} className="surface-subtle rounded-lg p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-[208px_1fr] gap-6 items-start">
              <div className="bg-[#FFFFFF] rounded-lg p-3 inline-flex items-center justify-center">
                <img
                  src={enrollment.qrCode}
                  alt="2FA QR"
                  className="w-44 h-44 object-contain"
                />
              </div>

              <div className="space-y-4">
                <p className="text-sm font-medium text-[#181A1F]">{t.admin.secMfaScanStep}</p>

                <div className="space-y-1.5">
                  <div className="text-xs text-[#767D8A]">{t.admin.secMfaManualSecret}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="px-3 py-1.5 rounded bg-[#FFFFFF] text-[#181A1F] text-xs font-mono-tabular break-all">
                      {enrollment.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopySecret()}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {copiedSecret ? t.app.copied : t.app.copy}
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <label
                    htmlFor="mfa-enroll-code"
                    className="block text-sm font-medium text-[#181A1F]"
                  >
                    {t.admin.secMfaVerifyStep}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      id="mfa-enroll-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      placeholder="000000"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="field-input max-w-[180px] font-mono-tabular text-center text-lg tracking-widest"
                    />
                    <button
                      type="submit"
                      disabled={busy || totpCode.length !== 6}
                      className="btn-primary text-sm"
                    >
                      {busy ? t.admin.mfaVerifying : t.admin.secMfaActivateBtn}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEnrollment(null);
                        setTotpCode('');
                      }}
                      className="btn-ghost text-sm"
                    >
                      {t.app.cancel}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Global Site Visual Settings: Snowfall Effect */}
      <div className="sheet rounded-lg p-6 sm:p-8 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#E7EEF6] text-[#1D3557] inline-flex items-center justify-center shrink-0">
              <SnowflakeIcon className="w-4 h-4" />
            </span>
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.adminPro.snowCardTitle}
            </h2>
          </div>

          {snowfallDbReady && !quizService.isDemo && (
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
              {t.adminPro.snowDbSynced}
            </span>
          )}
        </div>

        <ToggleSwitch
          checked={snowfallEnabled}
          disabled={snowfallBusy}
          onChange={onToggleSnowfall}
          label={`${t.adminPro.snowLabel}: ${snowfallEnabled ? t.adminPro.snowOn : t.adminPro.snowOff}`}
          description={t.adminPro.snowCardDesc}
        />

        {!snowfallDbReady && !quizService.isDemo && (
          <div className="rounded-lg bg-[#F7EFE1] text-[#9A6316] px-4 py-2.5 text-xs leading-relaxed">
            {t.adminPro.snowDbLocalNote}
          </div>
        )}
      </div>

      {/* Global Sign-Out (Classroom PC Safety) */}
      <div className="sheet rounded-lg p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.admin.secGlobalSignOutTitle}
          </h2>
          <p className="text-sm text-[#4E5563] leading-relaxed">{t.admin.secGlobalSignOutDesc}</p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSignOutAll()}
          className="btn-danger text-sm"
        >
          {t.admin.secGlobalSignOutBtn}
        </button>
      </div>

      {/* Hardening Checklist */}
      <div className="sheet rounded-lg p-6 sm:p-8 space-y-4">
        <h2 className="font-academic text-lg font-semibold text-[#181A1F]">
          {t.admin.secChecklistTitle}
        </h2>
        <div className="space-y-2.5 text-sm text-[#4E5563]">
          <div className="flex items-start gap-3">
            <span
              className={`px-2 py-0.5 rounded text-xs font-mono-tabular font-semibold shrink-0 ${
                status?.strict_migration_ready
                  ? 'bg-[#E5F2EC] text-[#1F6B48]'
                  : 'bg-[#F7EFE1] text-[#9A6316]'
              }`}
            >
              {status?.strict_migration_ready ? 'OK' : '1'}
            </span>
            <span>{t.admin.secChecklistSql}</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="px-2 py-0.5 rounded text-xs font-mono-tabular font-semibold shrink-0 bg-[#E7EEF6] text-[#1D3557]">
              2
            </span>
            <span>{t.admin.secChecklistSignup}</span>
          </div>
          <div className="flex items-start gap-3">
            <span
              className={`px-2 py-0.5 rounded text-xs font-mono-tabular font-semibold shrink-0 ${
                HAS_CUSTOM_ADMIN_PATH
                  ? 'bg-[#E5F2EC] text-[#1F6B48]'
                  : 'bg-[#F7EFE1] text-[#9A6316]'
              }`}
            >
              {HAS_CUSTOM_ADMIN_PATH ? 'OK' : '3'}
            </span>
            <span>{t.admin.secChecklistPath}</span>
          </div>
        </div>
      </div>
      {/* Detailed Audit Log & Sign-In Attempts */}
      <AdminAuditLogPanel />
    </div>
  );
};
