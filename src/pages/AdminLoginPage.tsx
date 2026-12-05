import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { AdminUser } from '../types/quiz';
import { quizService } from '../services/quizService';
import { ToggleSwitch } from '../components/ToggleSwitch';
import {
  ADMIN_IDLE_MINUTES,
  getLoginCooldownRemainingSec,
  isEphemeralAdminSession,
  recordFailedAdminLogin,
  resetAdminLoginGuard,
} from '../lib/adminSecurity';

interface AdminLoginPageProps {
  pendingMfaUser?: AdminUser | null;
  idleLogoutNotice?: boolean;
  onSignedIn: (user: AdminUser) => void;
  onCancelMfa?: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  pendingMfaUser = null,
  idleLogoutNotice = false,
  onSignedIn,
  onCancelMfa,
}) => {
  const { t, errorText } = useI18n();
  const [email, setEmail] = useState(quizService.isDemo ? 'admin@cspu.uz' : '');
  const [password, setPassword] = useState(quizService.isDemo ? 'demo-access' : '');
  const [ephemeralMode, setEphemeralMode] = useState<boolean>(isEphemeralAdminSession);
  const [mfaCode, setMfaCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(getLoginCooldownRemainingSec);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec(getLoginCooldownRemainingSec());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const isMfaStep = Boolean(pendingMfaUser?.mfaRequired && pendingMfaUser.mfaFactorId);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rem = getLoginCooldownRemainingSec();
    if (rem > 0) {
      setCooldownSec(rem);
      void quizService.logAdminSignInAttempt({
        email: pendingMfaUser?.email || email.trim() || null,
        action: 'signin_rate_limited',
        outcome: 'blocked',
        reason: `MFA_COOLDOWN_${rem}S`,
      });
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const user = await quizService.signInAdmin(email.trim(), password, {
        ephemeral: ephemeralMode,
      });
      resetAdminLoginGuard();
      setCooldownSec(0);
      setMfaCode('');
      onSignedIn(user);
    } catch (err) {
      const guard = recordFailedAdminLogin();
      if (guard.cooldownSec > 0) {
        setCooldownSec(guard.cooldownSec);
      }
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMfaUser?.mfaFactorId) return;
    const rem = getLoginCooldownRemainingSec();
    if (rem > 0) {
      setCooldownSec(rem);
      void quizService.logAdminSignInAttempt({
        email: pendingMfaUser?.email || email.trim() || null,
        action: 'signin_rate_limited',
        outcome: 'blocked',
        reason: `MFA_COOLDOWN_${rem}S`,
      });
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const verified = await quizService.verifyAdminMfa(pendingMfaUser.mfaFactorId, mfaCode);
      resetAdminLoginGuard();
      setCooldownSec(0);
      onSignedIn(verified);
    } catch (err) {
      const guard = recordFailedAdminLogin();
      if (guard.cooldownSec > 0) {
        setCooldownSec(guard.cooldownSec);
      }
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  if (isMfaStep) {
    return (
      <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-16">
        <div className="sheet rounded-lg p-6 sm:p-9">
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.admin.mfaHeading}
          </h1>
          <p className="text-sm text-[#4E5563] leading-relaxed mt-2">{t.admin.mfaLead}</p>

          <form onSubmit={handleMfaSubmit} className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="admin-mfa-code"
                className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
              >
                {t.admin.mfaCodeLabel}
              </label>
              <input
                id="admin-mfa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                autoFocus
                placeholder="000000"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="field-input font-mono-tabular text-center text-2xl tracking-[0.35em] py-3"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || cooldownSec > 0 || mfaCode.length !== 6}
              className="btn-primary w-full py-3"
            >
              {cooldownSec > 0
                ? t.admin.cooldownWait.replace('{seconds}', String(cooldownSec))
                : loading
                  ? t.admin.mfaVerifying
                  : t.admin.mfaVerifyButton}
            </button>

            {onCancelMfa && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setError(null);
                  setMfaCode('');
                  onCancelMfa();
                }}
                className="btn-ghost w-full"
              >
                {t.admin.mfaCancelButton}
              </button>
            )}
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-16">
      <div className="sheet rounded-lg p-6 sm:p-9">
        <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
          {t.admin.loginHeading}
        </h1>
        <p className="text-sm text-[#4E5563] leading-relaxed mt-2">{t.admin.loginLead}</p>

        {idleLogoutNotice && (
          <div className="mt-4 rounded-md bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs leading-relaxed">
            {t.admin.idleLogoutNotice.replace('{minutes}', String(ADMIN_IDLE_MINUTES))}
          </div>
        )}

        {quizService.isDemo && (
          <div className="mt-4 rounded-md bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs">
            {t.admin.demoLoginHint}
          </div>
        )}

        <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
            >
              {t.admin.emailLabel}
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
            >
              {t.admin.passwordLabel}
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field-input"
            />
          </div>

          <div className="surface-subtle rounded-lg px-4 py-3">
            <ToggleSwitch
              checked={ephemeralMode}
              onChange={setEphemeralMode}
              label={t.admin.classroomModeLabel}
              description={t.admin.classroomModeHint}
            />
          </div>

          {error && (
            <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || cooldownSec > 0}
            className="btn-primary w-full py-3"
          >
            {cooldownSec > 0
              ? t.admin.cooldownWait.replace('{seconds}', String(cooldownSec))
              : loading
                ? t.admin.loggingIn
                : t.admin.loginButton}
          </button>
        </form>
      </div>
    </main>
  );
};
