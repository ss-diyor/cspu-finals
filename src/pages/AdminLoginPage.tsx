import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { useTheme } from '../lib/theme';
import type { AdminUser, DiscordLoginApprovalRequest } from '../types/quiz';
import { quizService } from '../services/quizService';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { BrandLoader } from '../components/BrandLoader';
import {
  ADMIN_IDLE_MINUTES,
  GOOGLE_OAUTH_CLIENT_ID,
  consumeAdminOAuthDeniedFlash,
  consumeBookmarkGateKeyFromUrl,
  getLoginCooldownRemainingSec,
  hasPassedAccessGateInSession,
  isEphemeralAdminSession,
  markAccessGatePassedInSession,
  markDiscordApprovalPassedInSession,
  recordFailedAdminLogin,
  resetAdminLoginGuard,
} from '../lib/adminSecurity';
import {
  createGoogleAuthNonce,
  loadGoogleIdentityScript,
  type GoogleAccountsIdApi,
} from '../lib/googleIdentity';

interface AdminLoginPageProps {
  pendingUser?: AdminUser | null;
  idleLogoutNotice?: boolean;
  onSignedIn: (user: AdminUser) => void;
  onCancelPending?: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  pendingUser = null,
  idleLogoutNotice = false,
  onSignedIn,
  onCancelPending,
}) => {
  const { t, locale, errorText } = useI18n();
  const { theme } = useTheme();

  // S4 Pre-Login Access Key Gate state
  const [gateChecked, setGateChecked] = useState<boolean>(() =>
    Boolean(pendingUser) || hasPassedAccessGateInSession()
  );
  const [gateRequired, setGateRequired] = useState<boolean>(false);
  const [gatePassed, setGatePassed] = useState<boolean>(() =>
    Boolean(pendingUser) || hasPassedAccessGateInSession()
  );
  const [gateInput, setGateInput] = useState('');
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Primary login state
  const [email, setEmail] = useState(quizService.isDemo ? 'admin@cspu.uz' : '');
  const [password, setPassword] = useState(quizService.isDemo ? 'demo-access' : '');
  const [ephemeralMode, setEphemeralMode] = useState<boolean>(isEphemeralAdminSession);
  const [trustDevice, setTrustDevice] = useState<boolean>(() => !isEphemeralAdminSession());
  const [mfaCode, setMfaCode] = useState('');
  const [useTotpFallback, setUseTotpFallback] = useState(false);

  // S5 Discord 1-Click Approval state
  const [approvalReq, setApprovalReq] = useState<DiscordLoginApprovalRequest | null>(null);
  const [approvalStatus, setApprovalStatus] = useState<'idle' | 'sending' | 'pending' | 'denied' | 'expired'>('idle');
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const requestedApprovalForUserRef = useRef<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const hasGoogleDirectClient = Boolean(GOOGLE_OAUTH_CLIENT_ID && !quizService.isDemo);
  const [gisStatus, setGisStatus] = useState<'idle' | 'ready' | 'fallback'>(() =>
    hasGoogleDirectClient ? 'idle' : 'fallback'
  );
  const [gisNonceVersion, setGisNonceVersion] = useState(0);
  const googleBtnHostRef = useRef<HTMLDivElement | null>(null);
  const ephemeralModeRef = useRef<boolean>(ephemeralMode);
  const onSignedInRef = useRef(onSignedIn);
  const errorTextRef = useRef(errorText);
  const [error, setError] = useState<string | null>(() => {
    if (consumeAdminOAuthDeniedFlash()) return 'ADMIN_ACCESS_DENIED';
    return null;
  });
  const [cooldownSec, setCooldownSec] = useState<number>(getLoginCooldownRemainingSec);

  useEffect(() => {
    ephemeralModeRef.current = ephemeralMode;
  }, [ephemeralMode]);

  useEffect(() => {
    onSignedInRef.current = onSignedIn;
  }, [onSignedIn]);

  useEffect(() => {
    errorTextRef.current = errorText;
  }, [errorText]);

  useEffect(() => {
    if (error === 'ADMIN_ACCESS_DENIED') {
      setError(t.errors.ADMIN_ACCESS_DENIED);
    }
  }, [error, t.errors.ADMIN_ACCESS_DENIED]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const oauthErr = params.get('error_description') || params.get('error');
      if (oauthErr) {
        setError(oauthErr);
        params.delete('error');
        params.delete('error_code');
        params.delete('error_description');
        const nextQuery = params.toString();
        const cleanUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (ephemeralMode) {
      setTrustDevice(false);
    }
  }, [ephemeralMode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec(getLoginCooldownRemainingSec());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  // S4 Gate check + 0-second `?key=...` Bookmark auto-pass
  useEffect(() => {
    if (pendingUser || hasPassedAccessGateInSession()) {
      setGatePassed(true);
      setGateRequired(false);
      setGateChecked(true);
      return;
    }

    let active = true;
    const bookmarkKey = consumeBookmarkGateKeyFromUrl();

    void (async () => {
      try {
        const status = await quizService.getAdminGateStatus();
        if (!active) return;
        if (!status.required) {
          setGateRequired(false);
          setGatePassed(true);
          setGateChecked(true);
          return;
        }
        setGateRequired(true);
        if (bookmarkKey) {
          const ok = await quizService.verifyAdminGateKey(bookmarkKey);
          if (!active) return;
          if (ok) {
            markAccessGatePassedInSession();
            setGatePassed(true);
          } else {
            setGateError(t.securityGates.gateInvalidKey);
          }
        }
      } catch {
        if (active) {
          setGateRequired(false);
          setGatePassed(true);
        }
      } finally {
        if (active) setGateChecked(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [pendingUser, t.securityGates.gateInvalidKey]);

  const handleGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = gateInput.trim();
    if (!clean) return;
    setGateBusy(true);
    setGateError(null);
    try {
      const ok = await quizService.verifyAdminGateKey(clean);
      if (ok) {
        markAccessGatePassedInSession();
        setGatePassed(true);
        setGateInput('');
      } else {
        setGateError(t.securityGates.gateInvalidKey);
      }
    } catch (err) {
      setGateError(errorText(err));
    } finally {
      setGateBusy(false);
    }
  };

  const isDiscordStep = Boolean(pendingUser?.discordApprovalRequired && !useTotpFallback);
  const isMfaStep = Boolean(pendingUser?.mfaRequired && pendingUser.mfaFactorId && !isDiscordStep);
  const showPrimaryLogin =
    gateChecked && !(gateRequired && !gatePassed && !pendingUser) && !isDiscordStep && !isMfaStep;

  useEffect(() => {
    if (!hasGoogleDirectClient || !showPrimaryLogin) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let lastRenderedWidth = 0;

    const clampWidth = (el: HTMLElement): number => {
      const measured = Math.floor(el.getBoundingClientRect().width);
      return Math.max(220, Math.min(400, measured || 320));
    };

    const renderButtonInto = (gsi: GoogleAccountsIdApi, host: HTMLElement, width: number) => {
      host.innerHTML = '';
      gsi.renderButton(host, {
        type: 'standard',
        theme: theme === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width,
        locale,
      });
      lastRenderedWidth = width;
    };

    void Promise.all([loadGoogleIdentityScript(), createGoogleAuthNonce()])
      .then(([gsi, { rawNonce, hashedNonce }]) => {
        if (cancelled) return;
        const host = googleBtnHostRef.current;
        if (!host) return;

        gsi.initialize({
          client_id: GOOGLE_OAUTH_CLIENT_ID,
          nonce: hashedNonce,
          auto_select: false,
          cancel_on_tap_outside: true,
          context: 'signin',
          ux_mode: 'popup',
          itp_support: true,
          callback: (resp) => {
            const rem = getLoginCooldownRemainingSec();
            if (rem > 0) {
              setCooldownSec(rem);
              return;
            }
            const credential = resp.credential?.trim();
            if (!credential) {
              setGisNonceVersion((v) => v + 1);
              return;
            }
            setError(null);
            setOauthLoading(true);
            void quizService
              .signInAdminWithGoogleIdToken(credential, rawNonce, {
                ephemeral: ephemeralModeRef.current,
              })
              .then((user) => {
                resetAdminLoginGuard();
                setCooldownSec(0);
                setMfaCode('');
                setUseTotpFallback(false);
                onSignedInRef.current(user);
              })
              .catch((err) => {
                const guard = recordFailedAdminLogin();
                if (guard.cooldownSec > 0) {
                  setCooldownSec(guard.cooldownSec);
                }
                setError(errorTextRef.current(err));
                setGisNonceVersion((v) => v + 1);
              })
              .finally(() => {
                setOauthLoading(false);
              });
          },
        });

        renderButtonInto(gsi, host, clampWidth(host));
        setGisStatus('ready');

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (cancelled || !googleBtnHostRef.current) return;
            const nextWidth = clampWidth(googleBtnHostRef.current);
            if (Math.abs(nextWidth - lastRenderedWidth) >= 16) {
              renderButtonInto(gsi, googleBtnHostRef.current, nextWidth);
            }
          });
          resizeObserver.observe(host);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGisStatus('fallback');
        }
      });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
    };
  }, [hasGoogleDirectClient, showPrimaryLogin, theme, locale, gisNonceVersion]);

  const sendDiscordApprovalRequest = useCallback(async () => {
    setApprovalStatus('sending');
    setApprovalError(null);
    try {
      const req = await quizService.requestDiscordLoginApproval();
      setApprovalReq(req);
      setApprovalStatus('pending');
    } catch (err) {
      setApprovalStatus('idle');
      setApprovalError(errorText(err));
    }
  }, [errorText]);

  // Auto-send Discord approval push when entering S5 step
  useEffect(() => {
    if (!isDiscordStep || !pendingUser) {
      requestedApprovalForUserRef.current = null;
      return;
    }
    if (requestedApprovalForUserRef.current === pendingUser.id) return;
    requestedApprovalForUserRef.current = pendingUser.id;
    void sendDiscordApprovalRequest();
  }, [isDiscordStep, pendingUser, sendDiscordApprovalRequest]);

  // Poll S5 approval status every 2 seconds while pending
  useEffect(() => {
    if (!isDiscordStep || !pendingUser || !approvalReq || approvalStatus !== 'pending') {
      return;
    }

    let active = true;
    const poll = async () => {
      try {
        const res = await quizService.checkDiscordLoginApproval(approvalReq.approval_id);
        if (!active) return;
        if (res.status === 'approved') {
          markDiscordApprovalPassedInSession(pendingUser.id);
          let trustedNow = false;
          if (trustDevice && !ephemeralMode) {
            try {
              await quizService.registerTrustedDevice();
              trustedNow = true;
            } catch {
              // non-blocking
            }
          }
          onSignedIn({
            ...pendingUser,
            discordApprovalRequired: false,
            mfaRequired: false,
            trustedDevice: trustedNow || pendingUser.trustedDevice,
          });
        } else if (res.status === 'denied') {
          setApprovalStatus('denied');
          window.setTimeout(() => {
            onCancelPending?.();
          }, 1600);
        } else if (res.status === 'expired') {
          setApprovalStatus('expired');
        }
      } catch {
        // transient network error; retry on next tick
      }
    };

    const tid = window.setInterval(() => void poll(), 2000);
    return () => {
      active = false;
      window.clearInterval(tid);
    };
  }, [isDiscordStep, pendingUser, approvalReq, approvalStatus, trustDevice, ephemeralMode, onSignedIn, onCancelPending]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rem = getLoginCooldownRemainingSec();
    if (rem > 0) {
      setCooldownSec(rem);
      void quizService.logAdminSignInAttempt({
        email: pendingUser?.email || email.trim() || null,
        action: 'signin_rate_limited',
        outcome: 'blocked',
        reason: `LOGIN_COOLDOWN_${rem}S`,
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
      setUseTotpFallback(false);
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

  const handleGoogleLogin = async () => {
    const rem = getLoginCooldownRemainingSec();
    if (rem > 0) {
      setCooldownSec(rem);
      return;
    }
    setError(null);
    setOauthLoading(true);
    try {
      await quizService.signInAdminWithGoogle({ ephemeral: ephemeralMode });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('OAUTH_DEMO_UNSUPPORTED')) {
        setError(t.admin.googleDemoUnsupported);
      } else {
        setError(errorText(err));
      }
      setOauthLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUser?.mfaFactorId) return;
    const rem = getLoginCooldownRemainingSec();
    if (rem > 0) {
      setCooldownSec(rem);
      void quizService.logAdminSignInAttempt({
        email: pendingUser.email || email.trim() || null,
        action: 'signin_rate_limited',
        outcome: 'blocked',
        reason: `MFA_COOLDOWN_${rem}S`,
      });
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const verified = await quizService.verifyAdminMfa(pendingUser.mfaFactorId, mfaCode);
      let trustedNow = false;
      if (trustDevice && !ephemeralMode) {
        try {
          await quizService.registerTrustedDevice();
          trustedNow = true;
        } catch {
          // non-blocking if migration_028 not installed yet
        }
      }
      resetAdminLoginGuard();
      setCooldownSec(0);
      onSignedIn({
        ...verified,
        discordApprovalRequired: false,
        trustedDevice: trustedNow || verified.trustedDevice,
        pinEnabled: pendingUser.pinEnabled,
        idleLockMinutes: pendingUser.idleLockMinutes,
      });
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

  if (!gateChecked) {
    return (
      <main className="max-w-md mx-auto px-4 sm:px-6 pt-12 pb-16">
        <div className="sheet rounded-xl p-10">
          <BrandLoader size="sm" />
        </div>
      </main>
    );
  }

  // Stage 0: S4 Pre-Login Access Gate
  if (gateRequired && !gatePassed && !pendingUser) {
    return (
      <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-16">
        <div className="sheet rounded-2xl p-6 sm:p-9 space-y-5">
          <div className="space-y-2">
            <span className="w-11 h-11 rounded-xl bg-[#E7EEF6] text-[#1D3557] inline-flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777Zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4" />
              </svg>
            </span>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.securityGates.gateLoginTitle}
            </h1>
            <p className="text-sm text-[#4E5563] leading-relaxed">
              {t.securityGates.gateLoginLead}
            </p>
          </div>

          <form onSubmit={handleGateSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-gate-key"
                className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
              >
                {t.securityGates.gateKeyLabel}
              </label>
              <input
                id="admin-gate-key"
                type="password"
                required
                autoFocus
                autoComplete="off"
                value={gateInput}
                onChange={(e) => setGateInput(e.target.value)}
                placeholder={t.securityGates.gateKeyPlaceholder}
                className="field-input font-mono-tabular"
              />
            </div>

            {gateError && (
              <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
                {gateError}
              </div>
            )}

            <button
              type="submit"
              disabled={gateBusy || !gateInput.trim()}
              className="btn-primary w-full py-3"
            >
              {gateBusy ? t.app.loading : t.securityGates.gateUnlockBtn}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // Stage 2A: S5 Discord 1-Click Approval Wait Screen
  if (isDiscordStep && pendingUser) {
    return (
      <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-16">
        <div className="sheet rounded-2xl p-6 sm:p-9 space-y-5">
          <div className="space-y-2">
            <span className="w-11 h-11 rounded-xl bg-[#E7EEF6] text-[#1D3557] inline-flex items-center justify-center">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
                <path d="M19.27 5.33A16.9 16.9 0 0 0 15.11 4c-.18.32-.39.75-.53 1.09a15.7 15.7 0 0 0-5.16 0C9.28 4.75 9.06 4.32 8.88 4a16.8 16.8 0 0 0-4.16 1.33C2.09 9.29 1.37 13.15 1.73 16.96a17 17 0 0 0 5.1 2.59c.41-.56.78-1.16 1.09-1.79-.6-.23-1.17-.51-1.72-.84.14-.11.29-.22.42-.33 3.31 1.54 6.91 1.54 10.18 0 .14.12.28.23.42.33-.55.33-1.12.61-1.72.84.31.63.68 1.23 1.09 1.79a16.9 16.9 0 0 0 5.1-2.59c.42-4.42-.72-8.25-2.42-11.63ZM8.68 14.62c-1 0-1.82-.92-1.82-2.05s.8-2.06 1.82-2.06c1.02 0 1.83.93 1.82 2.06 0 1.13-.81 2.05-1.82 2.05Zm6.64 0c-1 0-1.82-.92-1.82-2.05s.8-2.06 1.82-2.06c1.02 0 1.83.93 1.82 2.06 0 1.13-.8 2.05-1.82 2.05Z" />
              </svg>
            </span>
            <h1 className="font-academic text-2xl font-semibold text-[#181A1F]">
              {t.securityGates.discordWaitTitle}
            </h1>
            <p className="text-sm text-[#4E5563] leading-relaxed">
              {t.securityGates.discordWaitLead}
            </p>
          </div>

          {approvalStatus === 'pending' && (
            <div className="surface-subtle rounded-xl p-4 flex items-center gap-3 text-xs sm:text-sm text-[#181A1F]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1D3557] animate-pulse shrink-0" />
              <span>{t.securityGates.discordWaitingStatus}</span>
            </div>
          )}

          {approvalStatus === 'denied' && (
            <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm font-medium">
              {t.securityGates.discordDeniedTitle}
            </div>
          )}

          {approvalStatus === 'expired' && (
            <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-sm">
              {t.securityGates.discordExpiredDesc}
            </div>
          )}

          {approvalError && (
            <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
              {approvalError}
            </div>
          )}

          {!ephemeralMode && (
            <div className="surface-subtle rounded-xl px-4 py-3">
              <ToggleSwitch
                checked={trustDevice}
                onChange={setTrustDevice}
                label={t.securityGates.trustDeviceCheckboxLabel}
                description={t.securityGates.trustDeviceCheckboxDesc}
              />
            </div>
          )}

          {/* Demo-only inline Approve/Deny simulation helpers */}
          {approvalReq?.demo_approve_token && approvalStatus === 'pending' && (
            <div className="rounded-xl bg-[#F7EFE1] p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9A6316]">
                Demo Mode · Discord Simulation
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void quizService.decideDiscordLoginApproval(
                      approvalReq.demo_approve_token!,
                      'approve'
                    )
                  }
                  className="btn-primary text-xs py-1.5 px-3 flex-1"
                >
                  Approve (Demo)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void quizService.decideDiscordLoginApproval(
                      approvalReq.demo_deny_token!,
                      'deny'
                    )
                  }
                  className="btn-danger text-xs py-1.5 px-3 flex-1"
                >
                  Deny (Demo)
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2 pt-1">
            {(approvalStatus === 'expired' || approvalStatus === 'idle') && (
              <button
                type="button"
                onClick={() => void sendDiscordApprovalRequest()}
                className="btn-primary w-full py-2.5 text-sm"
              >
                {t.securityGates.discordResendBtn}
              </button>
            )}

            {pendingUser.mfaRequired && pendingUser.mfaFactorId && (
              <button
                type="button"
                onClick={() => setUseTotpFallback(true)}
                className="btn-secondary w-full py-2.5 text-xs sm:text-sm"
              >
                {t.securityGates.discordUseTotpInstead}
              </button>
            )}

            {onCancelPending && (
              <button
                type="button"
                onClick={() => onCancelPending()}
                className="btn-ghost w-full text-sm"
              >
                {t.admin.mfaCancelButton}
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  // Stage 2B: Standard TOTP 2FA Verification + S1 Trust Device Checkbox
  if (isMfaStep && pendingUser) {
    return (
      <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-16">
        <div className="sheet rounded-2xl p-6 sm:p-9">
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

            {!ephemeralMode && (
              <div className="surface-subtle rounded-xl px-4 py-3">
                <ToggleSwitch
                  checked={trustDevice}
                  onChange={setTrustDevice}
                  label={t.securityGates.trustDeviceCheckboxLabel}
                  description={t.securityGates.trustDeviceCheckboxDesc}
                />
              </div>
            )}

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

            {pendingUser.discordApprovalRequired && (
              <button
                type="button"
                disabled={loading}
                onClick={() => setUseTotpFallback(false)}
                className="btn-secondary w-full py-2.5 text-xs sm:text-sm"
              >
                {t.securityGates.discordUsePushInstead}
              </button>
            )}

            {onCancelPending && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setError(null);
                  setMfaCode('');
                  onCancelPending();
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

  // Stage 1: Primary Email + Password Login
  return (
    <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-16">
      <div className="sheet rounded-2xl p-6 sm:p-9">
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
            disabled={loading || oauthLoading || cooldownSec > 0}
            className="btn-primary w-full py-3"
          >
            {cooldownSec > 0
              ? t.admin.cooldownWait.replace('{seconds}', String(cooldownSec))
              : loading
                ? t.admin.loggingIn
                : t.admin.loginButton}
          </button>

          <div className="flex items-center gap-3 py-0.5">
            <div className="practice-divider flex-1" />
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#767D8A]">
              {t.admin.loginOrDivider}
            </span>
            <div className="practice-divider flex-1" />
          </div>

          {hasGoogleDirectClient && gisStatus !== 'fallback' ? (
            <div className="relative w-full">
              <div
                ref={googleBtnHostRef}
                className={`w-full min-h-[44px] flex items-center justify-center transition-opacity ${
                  loading || oauthLoading || cooldownSec > 0
                    ? 'pointer-events-none opacity-55'
                    : ''
                }`}
              />
              {gisStatus === 'idle' && (
                <button
                  type="button"
                  disabled
                  className="btn-secondary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2.5 absolute inset-0"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4 shrink-0">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.76H1.39v3.09A12 12 0 0 0 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.39 14.33a7.21 7.21 0 0 1 0-4.66V6.58H1.39a12 12 0 0 0 0 10.84l4-3.09Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.76 0 3.34.61 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.39 6.58l4 3.09A7.16 7.16 0 0 1 12 4.75Z"
                    />
                  </svg>
                  <span>{t.admin.loginWithGoogle}</span>
                </button>
              )}
              {oauthLoading && (
                <div className="absolute inset-0 rounded-md bg-[#F5F4EF]/90 dark:bg-[#1E222A]/90 border border-[#DDD9CE] dark:border-[#2E3440] flex items-center justify-center text-xs font-medium text-[#4E5563] dark:text-[#A3AAB8]">
                  {t.admin.loginWithGoogleBusy}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={loading || oauthLoading || cooldownSec > 0}
              onClick={() => void handleGoogleLogin()}
              className="btn-secondary w-full py-3 text-sm inline-flex items-center justify-center gap-2.5"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4 shrink-0">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.76H1.39v3.09A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.39 14.33a7.21 7.21 0 0 1 0-4.66V6.58H1.39a12 12 0 0 0 0 10.84l4-3.09Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.34.61 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.39 6.58l4 3.09A7.16 7.16 0 0 1 12 4.75Z"
                />
              </svg>
              <span>{oauthLoading ? t.admin.loginWithGoogleBusy : t.admin.loginWithGoogle}</span>
            </button>
          )}

          <div className="pt-2 flex items-center justify-center gap-3 text-[11px] text-[#767D8A]">
            <a
              href="/privacy"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1D3557] transition-colors"
            >
              {t.home.footerPrivacy}
            </a>
            <span aria-hidden="true">&middot;</span>
            <a
              href="/terms"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1D3557] transition-colors"
            >
              {t.home.footerTerms}
            </a>
          </div>
        </form>
      </div>
    </main>
  );
};
