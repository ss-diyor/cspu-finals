import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type {
  PublicGroupOption,
  StudentCodeLookupResult,
  StudentDashboardData,
} from '../types/quiz';
import { quizService } from '../services/quizService';
import { normalizeStudentCodeInput } from '../lib/studentAuth';
import { formatDateTime } from '../lib/format';
import { BrandLoader } from '../components/BrandLoader';
import { LiquidSegmentedControl } from '../components/LiquidSegmentedControl';
import {
  PracticeActivityBubbles,
  type PracticeDailyPoint,
} from '../components/PracticeActivityBubbles';

type CabinetTab = 'otp' | 'practice' | 'live' | 'certificates';

interface StudentProfilePageProps {
  onOpenOtpJoin: () => void;
  onOpenPractice: (quizId?: string) => void;
  onOpenLiveArena: () => void;
  onOpenVerifySerial: (serial: string) => void;
}

function formatSecCompact(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem}s`;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

function toDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export const StudentProfilePage: React.FC<StudentProfilePageProps> = ({
  onOpenOtpJoin,
  onOpenPractice,
  onOpenLiveArena,
  onOpenVerifySerial,
}) => {
  const { t, locale, errorText } = useI18n();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboard, setDashboard] = useState<StudentDashboardData | null>(null);
  const [activeTab, setActiveTab] = useState<CabinetTab>('otp');

  // Auth Gate State (Step 1: Code Lookup -> Step 2: Login / Roster Activation / Self-Register)
  const [groups, setGroups] = useState<PublicGroupOption[]>([]);
  const [codeInput, setCodeInput] = useState('');
  const [lookup, setLookup] = useState<StudentCodeLookupResult | null>(null);
  const [fullNameInput, setFullNameInput] = useState('');
  const [groupIdInput, setGroupIdInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinConfirmInput, setPinConfirmInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Change PIN Panel inside Cabinet
  const [pinPanelOpen, setPinPanelOpen] = useState(false);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [pinErr, setPinErr] = useState<string | null>(null);

  const resolveStudentErr = useCallback(
    (err: unknown): string => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('STUDENT_PROFILES_MIGRATION_REQUIRED')) {
        return t.studentProfile.errMigrationRequired;
      }
      if (msg.includes('INVALID_STUDENT_CODE')) return t.studentProfile.errInvalidCode;
      if (msg.includes('INVALID_STUDENT_PIN')) return t.studentProfile.errInvalidPin;
      if (msg.includes('INVALID_STUDENT_NAME')) return t.studentProfile.errInvalidName;
      if (msg.includes('STUDENT_INVALID_PIN')) return t.studentProfile.errWrongPin;
      if (msg.includes('STUDENT_NOT_FOUND')) return t.studentProfile.errNotFound;
      if (msg.includes('STUDENT_SUSPENDED')) return t.studentProfile.errSuspended;
      if (msg.includes('STUDENT_CODE_TAKEN')) return t.studentProfile.errCodeTaken;
      if (msg.includes('STUDENT_PIN_NOT_SET')) return t.studentProfile.errPinNotSet;
      return errorText(err);
    },
    [t, errorText]
  );

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await quizService.getStudentDashboard();
      setDashboard(data);
    } catch {
      setDashboard(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
    void quizService
      .listPublicGroupsForStudent()
      .then((list) => setGroups(list))
      .catch(() => {
        // non-blocking
      });
  }, [loadDashboard]);

  // Personal 14-day practice bubble series
  const personalDailySeries = useMemo<PracticeDailyPoint[]>(() => {
    const runs = dashboard?.practice_history ?? [];
    const days: Array<{ key: string; label: string }> = [];
    const byKey = new Map<string, { attempts: number; questions: number; accuracySum: number }>();

    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
      byKey.set(key, { attempts: 0, questions: 0, accuracySum: 0 });
      days.push({ key, label });
    }

    for (const r of runs) {
      const k = toDayKey(r.created_at);
      const b = byKey.get(k);
      if (b) {
        b.attempts += 1;
        b.questions += r.answered_count;
        b.accuracySum += r.accuracy_pct;
      }
    }

    return days.map((d) => {
      const b = byKey.get(d.key)!;
      return {
        ...d,
        attempts: b.attempts,
        questions: b.questions,
        avgAccuracy: b.attempts > 0 ? Math.round(b.accuracySum / b.attempts) : 0,
      };
    });
  }, [dashboard?.practice_history]);

  const personalMaxDaily = Math.max(1, ...personalDailySeries.map((d) => d.attempts));

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeStudentCodeInput(codeInput);
    if (clean.length < 3) {
      setAuthError(t.studentProfile.errInvalidCode);
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await quizService.studentLookupCode(clean);
      setCodeInput(res.student_code);
      setLookup(res);
      setFullNameInput(res.full_name ?? '');
      setGroupIdInput(res.group_id ?? '');
      setPinInput('');
      setPinConfirmInput('');
    } catch (err) {
      setAuthError(resolveStudentErr(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetLookup = () => {
    setLookup(null);
    setPinInput('');
    setPinConfirmInput('');
    setAuthError(null);
  };

  const handleAuthComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookup) return;
    const cleanPin = pinInput.replace(/[^0-9]/g, '');
    if (cleanPin.length < 4 || cleanPin.length > 6) {
      setAuthError(t.studentProfile.errInvalidPin);
      return;
    }

    const isRegisterFlow =
      lookup.status === 'available' ||
      lookup.status === 'roster_ready' ||
      lookup.status === 'needs_pin';

    if (isRegisterFlow && cleanPin !== pinConfirmInput.replace(/[^0-9]/g, '')) {
      setAuthError(t.studentProfile.errPinMismatch);
      return;
    }

    if (lookup.status === 'available' && fullNameInput.trim().length < 2) {
      setAuthError(t.studentProfile.errInvalidName);
      return;
    }

    setAuthBusy(true);
    setAuthError(null);
    try {
      if (lookup.status === 'login_ready') {
        await quizService.studentLoginWithPin(lookup.student_code, cleanPin);
      } else {
        await quizService.studentRegisterOrActivate({
          studentCode: lookup.student_code,
          pin: cleanPin,
          fullName: fullNameInput.trim() || undefined,
          groupId: groupIdInput || null,
        });
      }
      setLookup(null);
      setPinInput('');
      setPinConfirmInput('');
      await loadDashboard(false);
    } catch (err) {
      setAuthError(resolveStudentErr(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await quizService.studentLogout();
    setPinPanelOpen(false);
    await loadDashboard(false);
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinErr(null);
    setPinMsg(null);
    if (!/^[0-9]{4,6}$/.test(newPin)) {
      setPinErr(t.studentProfile.errInvalidPin);
      return;
    }
    setPinBusy(true);
    try {
      await quizService.studentChangePin(oldPin, newPin);
      setOldPin('');
      setNewPin('');
      setPinMsg(t.studentProfile.pinChangedSuccess);
    } catch (err) {
      setPinErr(resolveStudentErr(err));
    } finally {
      setPinBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16">
        <div className="sheet rounded-2xl p-12">
          <BrandLoader size="md" />
        </div>
      </main>
    );
  }

  // ============================================================================
  // UNAUTHENTICATED: STUDENT PASSPORT GATE (SIGN IN / ROSTER ACTIVATE / SELF-REGISTER)
  // ============================================================================
  if (!dashboard?.authenticated || !dashboard.profile) {
    return (
      <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-20">
        <div className="sheet rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2.5 text-center">
            <span className="w-12 h-12 mx-auto rounded-2xl bg-[#E7EEF6] text-[#1D3557] inline-flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
              </svg>
            </span>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.studentProfile.gateTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">
              {t.studentProfile.gateLead}
            </p>
          </div>

          {dashboard && !dashboard.dbReady && !quizService.isDemo && (
            <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs leading-relaxed">
              {t.studentProfile.errMigrationRequired}
            </div>
          )}

          {!lookup ? (
            <form onSubmit={handleLookupSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="student-passport-code"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-2"
                >
                  {t.studentProfile.codeLabel}
                </label>
                <input
                  id="student-passport-code"
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  maxLength={32}
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(normalizeStudentCodeInput(e.target.value));
                    setAuthError(null);
                  }}
                  placeholder={t.studentProfile.codePlaceholder}
                  className="field-input font-mono-tabular text-base tracking-wider"
                />
                <p className="text-[11px] text-[#767D8A] mt-1.5 leading-relaxed">
                  {t.studentProfile.codeHint}
                </p>
              </div>

              {authError && (
                <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-xs font-medium">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy || codeInput.trim().length < 3}
                className="btn-primary w-full py-3 text-sm"
              >
                {authBusy ? t.app.loading : t.studentProfile.continueBtn}
              </button>
            </form>
          ) : lookup.status === 'suspended' ? (
            <div className="space-y-4 text-center">
              <div className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3.5 text-sm">
                {t.studentProfile.errSuspended}
              </div>
              <button
                type="button"
                onClick={handleResetLookup}
                className="btn-secondary w-full py-2.5 text-sm"
              >
                {t.studentProfile.changeCodeBtn}
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuthComplete} className="space-y-4">
              {/* Detected Profile Banner */}
              <div className="surface-subtle rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-[#1D3557]">
                    {lookup.student_code}
                  </span>
                  <span
                    className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${
                      lookup.status === 'login_ready'
                        ? 'bg-[#E7EEF6] text-[#1D3557]'
                        : lookup.status === 'roster_ready' || lookup.status === 'needs_pin'
                          ? 'bg-[#E5F2EC] text-[#1F6B48]'
                          : 'bg-[#F7EFE1] text-[#9A6316]'
                    }`}
                  >
                    {lookup.status === 'login_ready'
                      ? t.studentProfile.statusLoginReady
                      : lookup.status === 'roster_ready' || lookup.status === 'needs_pin'
                        ? t.studentProfile.statusRosterFound
                        : t.studentProfile.statusNewSelf}
                  </span>
                </div>
                {lookup.full_name && (
                  <div className="text-sm font-semibold text-[#181A1F]">{lookup.full_name}</div>
                )}
                {lookup.group_name && (
                  <div className="text-xs text-[#4E5563]">{lookup.group_name}</div>
                )}
              </div>

              {/* Self-Registration Name & Group Fields */}
              {lookup.status === 'available' && (
                <>
                  <div>
                    <label
                      htmlFor="student-reg-name"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                    >
                      {t.studentProfile.fullNameLabel}
                    </label>
                    <input
                      id="student-reg-name"
                      type="text"
                      required
                      autoFocus
                      maxLength={120}
                      value={fullNameInput}
                      onChange={(e) => setFullNameInput(e.target.value)}
                      placeholder={t.studentProfile.fullNamePlaceholder}
                      className="field-input"
                    />
                  </div>

                  {groups.length > 0 && (
                    <div>
                      <label
                        htmlFor="student-reg-group"
                        className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                      >
                        {t.studentProfile.groupLabel}
                      </label>
                      <div className="relative">
                        <select
                          id="student-reg-group"
                          value={groupIdInput}
                          onChange={(e) => setGroupIdInput(e.target.value)}
                          className="field-input pr-9 cursor-pointer"
                        >
                          <option value="">{t.studentProfile.groupOptionalPlaceholder}</option>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name} ({g.code})
                            </option>
                          ))}
                        </select>
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#767D8A]"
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
                  )}
                </>
              )}

              {/* PIN Input */}
              <div>
                <label
                  htmlFor="student-pin-input"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                >
                  {lookup.status === 'login_ready'
                    ? t.studentProfile.enterPinLabel
                    : t.studentProfile.createPinLabel}
                </label>
                <input
                  id="student-pin-input"
                  type="password"
                  inputMode="numeric"
                  required
                  autoFocus={lookup.status !== 'available'}
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="field-input font-mono-tabular text-center text-xl tracking-[0.4em]"
                />
              </div>

              {lookup.status !== 'login_ready' && (
                <div>
                  <label
                    htmlFor="student-pin-confirm"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5"
                  >
                    {t.studentProfile.confirmPinLabel}
                  </label>
                  <input
                    id="student-pin-confirm"
                    type="password"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={pinConfirmInput}
                    onChange={(e) =>
                      setPinConfirmInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))
                    }
                    placeholder="••••"
                    className="field-input font-mono-tabular text-center text-xl tracking-[0.4em]"
                  />
                </div>
              )}

              {authError && (
                <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-xs font-medium">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy || pinInput.length < 4}
                className="btn-primary w-full py-3 text-sm"
              >
                {authBusy
                  ? t.app.loading
                  : lookup.status === 'login_ready'
                    ? t.studentProfile.signInBtn
                    : lookup.status === 'available'
                      ? t.studentProfile.createProfileBtn
                      : t.studentProfile.activateProfileBtn}
              </button>

              <button
                type="button"
                onClick={handleResetLookup}
                className="btn-ghost w-full text-xs"
              >
                {t.studentProfile.changeCodeBtn}
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  // ============================================================================
  // AUTHENTICATED: UNIFIED STUDENT RESULTS CABINET
  // ============================================================================
  const { profile, summary, otp_history, practice_history, live_history, certificates } = dashboard;

  return (
    <main className="w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-4 pb-16 space-y-6">
      {/* Top Identity Hero Sheet */}
      <section className="sheet rounded-2xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[#1D3557] text-[#FFFFFF] font-academic text-xl font-bold inline-flex items-center justify-center shrink-0">
              {getInitials(profile.full_name)}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-tabular text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#E7EEF6] text-[#1D3557]">
                  {profile.student_code}
                </span>
                {profile.group_name && (
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full surface-subtle text-[#4E5563]">
                    {profile.group_name}
                  </span>
                )}
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                    profile.source === 'roster'
                      ? 'bg-[#E5F2EC] text-[#1F6B48]'
                      : 'surface-subtle text-[#767D8A]'
                  }`}
                >
                  {profile.source === 'roster'
                    ? t.studentProfile.badgeRoster
                    : t.studentProfile.badgeSelf}
                </span>
              </div>
              <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F] truncate">
                {profile.full_name}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadDashboard(true)}
              className="btn-secondary text-xs sm:text-sm px-3.5 py-2"
            >
              {refreshing ? t.app.loading : t.adminPro.refreshBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                setPinPanelOpen((prev) => !prev);
                setPinErr(null);
                setPinMsg(null);
              }}
              className="btn-secondary text-xs sm:text-sm px-3.5 py-2"
            >
              {t.studentProfile.changePinBtn}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="btn-ghost text-xs sm:text-sm text-[#9E2A2B] hover:bg-[#F8E8E8]"
            >
              {t.app.signOut}
            </button>
          </div>
        </div>

        {/* Optional Change PIN Inline Drawer */}
        {pinPanelOpen && (
          <form
            onSubmit={handleChangePinSubmit}
            className="surface-subtle rounded-xl p-4 sm:p-5 space-y-3"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#4E5563]">
              {t.studentProfile.changePinBtn}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-medium text-[#767D8A] mb-1">
                  {t.studentProfile.currentPinLabel}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={oldPin}
                  onChange={(e) => setOldPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#767D8A] mb-1">
                  {t.studentProfile.newPinLabel}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={pinBusy || oldPin.length < 4 || newPin.length < 4}
                className="btn-primary py-2.5 text-xs sm:text-sm"
              >
                {pinBusy ? t.app.saving : t.app.save}
              </button>
            </div>
            {pinErr && <p className="text-xs text-[#9E2A2B] font-medium">{pinErr}</p>}
            {pinMsg && <p className="text-xs text-[#1F6B48] font-medium">{pinMsg}</p>}
          </form>
        )}

        {/* 4 Unified KPI Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">{t.studentProfile.kpiOtp}</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1">
              {summary.otp_count}
            </div>
            <div className="text-xs text-[#4E5563] mt-1">
              {t.studentProfile.kpiAvgAcc.replace('{pct}', String(summary.otp_avg_accuracy))}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">{t.studentProfile.kpiPractice}</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1">
              {summary.practice_count}
            </div>
            <div className="text-xs text-[#4E5563] mt-1">
              {summary.practice_questions} {t.practice.questionsShort} · {summary.practice_avg_accuracy}%
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">{t.studentProfile.kpiLive}</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1">
              {summary.live_count}
            </div>
            <div className="text-xs text-[#4E5563] mt-1">
              {t.studentProfile.kpiLiveSub
                .replace('{podiums}', String(summary.live_podiums))
                .replace('{best}', String(summary.live_best_score))}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">
              {t.studentProfile.kpiCertificates}
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1">
              {summary.certificates_count}
            </div>
            <div className="text-xs text-[#4E5563] mt-1">{t.studentProfile.kpiCertSub}</div>
          </div>
        </div>
      </section>

      {/* Gliding 4-Tab Section Switcher */}
      <div className="w-full overflow-x-auto no-scrollbar pb-1">
        <LiquidSegmentedControl<CabinetTab>
          variant="accent"
          value={activeTab}
          onChange={setActiveTab}
          className="inline-flex items-center gap-1"
          itemClassName="px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap"
          options={[
            { value: 'otp', label: `${t.studentProfile.tabOtp} (${otp_history.length})` },
            { value: 'practice', label: `${t.studentProfile.tabPractice} (${practice_history.length})` },
            { value: 'live', label: `${t.studentProfile.tabLive} (${live_history.length})` },
            { value: 'certificates', label: `${t.studentProfile.tabCertificates} (${certificates.length})` },
          ]}
        />
      </div>

      {/* TAB 1: OTP EXAMS HISTORY */}
      {activeTab === 'otp' && (
        <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
          {otp_history.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.studentProfile.emptyOtpTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#4E5563] max-w-md mx-auto">
                {t.studentProfile.emptyOtpDesc}
              </p>
              <button type="button" onClick={onOpenOtpJoin} className="btn-primary text-sm">
                {t.app.studentPortal}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {otp_history.map((item) => {
                const badgeCls =
                  item.accuracy_pct >= 75
                    ? 'bg-[#E5F2EC] text-[#1F6B48]'
                    : item.accuracy_pct >= 50
                      ? 'bg-[#E7EEF6] text-[#1D3557]'
                      : 'bg-[#F8E8E8] text-[#9E2A2B]';
                return (
                  <div
                    key={item.participant_id}
                    className="surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm sm:text-base text-[#181A1F] truncate">
                          {item.quiz_title}
                        </span>
                        {item.quiz_subject && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#E7EEF6] text-[#1D3557] font-medium">
                            {item.quiz_subject}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#767D8A] flex flex-wrap items-center gap-2">
                        <span>{item.session_title}</span>
                        {item.group_name && <span>· {item.group_name}</span>}
                        <span>· {formatDateTime(item.joined_at, locale)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="font-mono-tabular text-sm font-semibold text-[#181A1F]">
                          {item.correct_count} / {item.total_questions}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[#767D8A]">
                          {item.total_points} pts
                        </div>
                      </div>
                      <span
                        className={`font-mono-tabular text-xs font-bold px-3 py-1.5 rounded-full ${badgeCls}`}
                      >
                        {item.accuracy_pct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: OPEN PRACTICE HISTORY + PERSONAL 14-DAY LIQUID BUBBLES */}
      {activeTab === 'practice' && (
        <div className="space-y-5">
          {practice_history.length > 0 && (
            <PracticeActivityBubbles
              days={personalDailySeries}
              maxDailyAttempts={personalMaxDaily}
            />
          )}

          <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
            {practice_history.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                  {t.studentProfile.emptyPracticeTitle}
                </h2>
                <p className="text-xs sm:text-sm text-[#4E5563] max-w-md mx-auto">
                  {t.studentProfile.emptyPracticeDesc}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenPractice()}
                  className="btn-primary text-sm"
                >
                  {t.app.openPractice}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {practice_history.map((run) => {
                  const badgeCls =
                    run.accuracy_pct >= 75
                      ? 'bg-[#E5F2EC] text-[#1F6B48]'
                      : run.accuracy_pct >= 50
                        ? 'bg-[#E7EEF6] text-[#1D3557]'
                        : 'bg-[#F8E8E8] text-[#9E2A2B]';
                  return (
                    <div
                      key={run.id}
                      className="surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-[#181A1F] truncate">
                            {run.quiz_title}
                          </span>
                          {run.quiz_subject && (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#E7EEF6] text-[#1D3557] font-medium">
                              {run.quiz_subject}
                            </span>
                          )}
                          {run.timed && (
                            <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#F7EFE1] text-[#9A6316] font-semibold">
                              {t.practiceStats.badgeTimed}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#767D8A] font-mono-tabular">
                          {formatDateTime(run.created_at, locale)} · {formatSecCompact(run.elapsed_sec)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono-tabular text-xs font-semibold text-[#4E5563]">
                          {run.correct_count}/{run.total_questions}
                        </span>
                        <span
                          className={`font-mono-tabular text-xs font-bold px-3 py-1 rounded-full ${badgeCls}`}
                        >
                          {run.accuracy_pct}%
                        </span>
                        {run.quiz_id && (
                          <button
                            type="button"
                            onClick={() => onOpenPractice(run.quiz_id!)}
                            className="btn-secondary text-xs py-1.5 px-3"
                          >
                            {t.studentProfile.retryPracticeBtn}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: LIVE ARENA (KAHOOT) HISTORY */}
      {activeTab === 'live' && (
        <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
          {live_history.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.studentProfile.emptyLiveTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#4E5563] max-w-md mx-auto">
                {t.studentProfile.emptyLiveDesc}
              </p>
              <button type="button" onClick={onOpenLiveArena} className="btn-primary text-sm">
                {t.app.liveArena}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {live_history.map((item) => {
                const rankStyle =
                  item.rank === 1
                    ? 'bg-[#F7EFE1] text-[#9A6316]'
                    : item.rank === 2
                      ? 'bg-[#E7EEF6] text-[#1D3557]'
                      : item.rank === 3
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : 'bg-[#FFFFFF] text-[#4E5563]';
                return (
                  <div
                    key={item.player_id}
                    className="surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`w-11 h-11 rounded-xl font-mono-tabular text-sm font-bold inline-flex items-center justify-center shrink-0 ${rankStyle}`}
                      >
                        #{item.rank}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-sm sm:text-base text-[#181A1F] truncate">
                          {item.game_title}
                        </div>
                        <div className="text-xs text-[#767D8A] flex flex-wrap items-center gap-2">
                          <span>{item.nickname}</span>
                          <span>
                            · #{item.rank} / {item.total_players}
                          </span>
                          <span>· {formatDateTime(item.joined_at, locale)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="font-mono-tabular text-base font-bold text-[#1D3557]">
                          {item.score.toLocaleString()}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[#767D8A]">
                          {item.correct_count}/{item.answered_count} · {item.accuracy_pct}%
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: MY CERTIFICATES */}
      {activeTab === 'certificates' && (
        <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
          {certificates.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.studentProfile.emptyCertTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#4E5563] max-w-md mx-auto">
                {t.studentProfile.emptyCertDesc}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {certificates.map((cert) => (
                <div
                  key={cert.serial}
                  className="surface-subtle rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
                        #{cert.place} · {cert.grade || cert.score}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#767D8A]">
                        {cert.serial}
                      </span>
                    </div>
                    <div className="font-academic text-lg font-semibold text-[#181A1F]">
                      {cert.subject || 'CSPU Finals'}
                    </div>
                    <div className="text-xs text-[#767D8A]">
                      {cert.group_name}
                      {cert.issue_date ? ` · ${cert.issue_date}` : ''}
                    </div>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => onOpenVerifySerial(cert.serial)}
                      className="btn-secondary text-xs py-2 px-3.5"
                    >
                      {t.studentProfile.openCertificateBtn}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
};
