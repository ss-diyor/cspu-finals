import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  Group,
  GroupRosterStudent,
  OtpCode,
  OtpType,
  QuestionSelectionMode,
  Quiz,
  QuizSession,
  SessionMode,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDateTime } from '../../lib/format';
import { exportOtpsCsv } from '../../lib/csvExport';
import { exportGroupRosterCsv, parseRosterLines } from '../../lib/backupAndRoster';
import { Modal } from '../../components/Modal';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { QuestionRangePicker } from '../../components/QuestionRangePicker';
import { BrandLoader } from '../../components/BrandLoader';

interface GroupDetailViewProps {
  group: Group;
  onBack: () => void;
  onOpenMonitor: (sessionId: string) => void;
}

export const GroupDetailView: React.FC<GroupDetailViewProps> = ({
  group,
  onBack,
  onOpenMonitor,
}) => {
  const { t, locale, errorText } = useI18n();
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [otps, setOtps] = useState<OtpCode[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Launch Session modal state
  const [sessionModal, setSessionModal] = useState(false);
  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionMode, setSessionMode] = useState<SessionMode>('sync');
  const [selectedVariants, setSelectedVariants] = useState<string[]>([]);
  const [assignVariantTicket, setAssignVariantTicket] = useState(false);
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(200);
  const [questionCount, setQuestionCount] = useState<number>(30);
  const [selectionMode, setSelectionMode] = useState<QuestionSelectionMode>('random_all');
  const [randomizePerStudent, setRandomizePerStudent] = useState(false);
  const [limitDuration, setLimitDuration] = useState(false);
  const [closesAtLocal, setClosesAtLocal] = useState('');
  const [allowStudentStart, setAllowStudentStart] = useState(false);
  const [minReady, setMinReady] = useState(2);
  const [creatingSession, setCreatingSession] = useState(false);

  // Generate OTP modal state
  const [otpModal, setOtpModal] = useState(false);
  const [otpType, setOtpType] = useState<OtpType>('shared');
  const [otpSessionId, setOtpSessionId] = useState<string>('');
  const [otpLabel, setOtpLabel] = useState('');
  const [otpMaxUses, setOtpMaxUses] = useState('');
  const [otpExpiresHours, setOtpExpiresHours] = useState('');
  const [otpBatchCount, setOtpBatchCount] = useState(10);
  const [otpRoster, setOtpRoster] = useState('');
  const [generatingOtp, setGeneratingOtp] = useState(false);

  // Permanent Group Student Roster state
  const [roster, setRoster] = useState<GroupRosterStudent[]>([]);
  const [rosterDbReady, setRosterDbReady] = useState(true);
  const [rosterSearch, setRosterSearch] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentId, setNewStudentId] = useState('');
  const [rosterBusy, setRosterBusy] = useState(false);
  const [bulkRosterModal, setBulkRosterModal] = useState(false);
  const [bulkRosterText, setBulkRosterText] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sList, oList, qList, rosterRes] = await Promise.all([
        quizService.listSessions(group.id),
        quizService.listOtps(group.id),
        quizService.listQuizzes(),
        quizService.listGroupRoster(group.id).catch(() => ({
          students: [] as GroupRosterStudent[],
          dbReady: false,
        })),
      ]);
      setSessions(sList);
      setOtps(oList);
      setQuizzes(qList);
      setRoster(rosterRes.students);
      setRosterDbReady(rosterRes.dbReady);
      if (!selectedQuizId && qList.length > 0) {
        setSelectedQuizId(qList[0].id);
      }
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [group.id, selectedQuizId, errorText]);

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim()) return;
    setRosterBusy(true);
    try {
      const res = await quizService.addGroupRosterStudents(group.id, [
        {
          full_name: newStudentName.trim(),
          student_identifier: newStudentId.trim() || null,
        },
      ]);
      setRoster(res.students);
      setRosterDbReady(res.dbReady);
      setNewStudentName('');
      setNewStudentId('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRosterBusy(false);
    }
  };

  const handleBulkAddRoster = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRosterLines(bulkRosterText);
    if (parsed.length === 0) return;
    setRosterBusy(true);
    try {
      const res = await quizService.addGroupRosterStudents(group.id, parsed);
      setRoster(res.students);
      setRosterDbReady(res.dbReady);
      setBulkRosterText('');
      setBulkRosterModal(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRosterBusy(false);
    }
  };

  const handleDeleteRosterStudent = async (st: GroupRosterStudent) => {
    setRosterBusy(true);
    try {
      await quizService.deleteGroupRosterStudent(st.id, group.id);
      setRoster((prev) => prev.filter((item) => item.id !== st.id));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRosterBusy(false);
    }
  };

  const handleClearRoster = async () => {
    if (!window.confirm(t.roster.clearConfirm)) return;
    setRosterBusy(true);
    try {
      await quizService.clearGroupRoster(group.id);
      setRoster([]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRosterBusy(false);
    }
  };

  const handleFillOtpFromRoster = () => {
    if (roster.length === 0) return;
    const lines = roster.map((st) =>
      st.student_identifier ? `${st.full_name}, ${st.student_identifier}` : st.full_name
    );
    setOtpRoster(lines.join('\n'));
  };

  const filteredRoster = roster.filter((st) => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      st.full_name.toLowerCase().includes(q) ||
      (st.student_identifier ?? '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
  };

  const selectedQuiz = quizzes.find((q) => q.id === selectedQuizId) ?? null;
  const variantEntries = Object.entries(selectedQuiz?.variant_counts ?? {});
  const activeVariants =
    selectedVariants.length > 0
      ? variantEntries.filter(([v]) => selectedVariants.includes(v))
      : variantEntries;
  const ticketModeEligible = sessionMode === 'self_paced' && activeVariants.length >= 2;
  const effectiveTicketMode = ticketModeEligible && assignVariantTicket;

  const maxBankQuestions = (() => {
    if (!selectedQuiz) return 1;
    if (effectiveTicketMode && activeVariants.length > 0) {
      return Math.max(1, Math.min(...activeVariants.map(([, cnt]) => cnt)));
    }
    if (selectedVariants.length > 0 && activeVariants.length > 0) {
      return Math.max(
        1,
        activeVariants.reduce((sum, [, cnt]) => sum + cnt, 0)
      );
    }
    return Math.max(1, selectedQuiz.question_count ?? 1);
  })();

  const safeRangeStart = Math.max(1, Math.min(maxBankQuestions, Math.round(rangeStart || 1)));
  const safeRangeEnd = Math.max(
    safeRangeStart,
    Math.min(maxBankQuestions, Math.round(rangeEnd || maxBankQuestions))
  );
  const rangedPoolMax = safeRangeEnd - safeRangeStart + 1;
  const clampedCount = Math.max(1, Math.min(rangedPoolMax, questionCount || 1));
  const takeEnd = safeRangeStart + clampedCount - 1;
  const isCustomRange = safeRangeStart > 1 || safeRangeEnd < maxBankQuestions;

  useEffect(() => {
    setRangeStart((prev) => Math.max(1, Math.min(maxBankQuestions, prev || 1)));
    setRangeEnd((prev) => {
      if (!prev || prev > maxBankQuestions) return maxBankQuestions;
      return prev;
    });
  }, [maxBankQuestions]);

  const selectionShortLabel = (mode?: QuestionSelectionMode) => {
    if (mode === 'random_all') return t.admin.selShortRandomAll;
    if (mode === 'range_shuffled') return t.admin.selShortRangeShuffled;
    return t.admin.selShortRangeOrdered;
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuizId || !sessionTitle.trim()) return;
    setCreatingSession(true);
    setError(null);
    try {
      const created = await quizService.createSession({
        group_id: group.id,
        quiz_id: selectedQuizId,
        title: sessionTitle,
        mode: sessionMode,
        closes_at: limitDuration && closesAtLocal ? new Date(closesAtLocal).toISOString() : null,
        allow_student_start: sessionMode === 'sync' ? allowStudentStart : false,
        min_ready_to_start: Math.max(1, minReady),
        question_count: clampedCount,
        question_selection_mode: selectionMode,
        randomize_per_participant:
          sessionMode === 'self_paced' && !effectiveTicketMode && selectionMode !== 'range_ordered'
            ? randomizePerStudent
            : false,
        selected_variants: selectedVariants.length > 0 ? selectedVariants : null,
        assign_variant_per_participant: effectiveTicketMode,
        question_range_start: isCustomRange ? safeRangeStart : null,
        question_range_end: isCustomRange ? safeRangeEnd : null,
      });
      setSessionModal(false);
      setSessionTitle('');
      onOpenMonitor(created.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setCreatingSession(false);
    }
  };

  const handleGenerateOtps = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingOtp(true);
    setError(null);
    try {
      const expiresAt =
        otpExpiresHours.trim() && Number(otpExpiresHours) > 0
          ? new Date(Date.now() + Number(otpExpiresHours) * 3600 * 1000).toISOString()
          : null;

      let entries: Array<{ name: string; student_id?: string }> | undefined;
      if (otpType === 'single_use' && otpRoster.trim()) {
        entries = otpRoster
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const [studentName, studentId] = line.split(/[,;\t]/).map((s) => s.trim());
            return { name: studentName || '', student_id: studentId || undefined };
          });
      }

      await quizService.generateOtps({
        group_id: group.id,
        session_id: otpSessionId || null,
        otp_type: otpType,
        count: otpType === 'shared' ? 1 : entries ? entries.length : otpBatchCount,
        max_uses: otpType === 'shared' && otpMaxUses.trim() ? Number(otpMaxUses) : null,
        expires_at: expiresAt,
        label: otpLabel.trim() || null,
        entries,
      });
      setOtpModal(false);
      setOtpLabel('');
      setOtpRoster('');
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setGeneratingOtp(false);
    }
  };

  const handleToggleOtp = async (otp: OtpCode) => {
    try {
      await quizService.toggleOtpActive(otp.id, !otp.is_active);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const handleDeleteOtp = async (otpId: string) => {
    try {
      await quizService.deleteOtp(otpId);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const handleDeleteSession = async (session: QuizSession) => {
    if (!window.confirm(`${t.app.confirmDelete}\n${session.title}`)) return;
    try {
      await quizService.deleteSession(session.id);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button type="button" onClick={onBack} className="btn-ghost text-xs mb-2 px-0">
            {t.app.back} · {t.admin.navGroups}
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557]">
              {group.code}
            </span>
            {group.subject && <span className="text-sm text-[#4E5563]">{group.subject}</span>}
          </div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1.5">
            {group.name}
          </h1>
          {group.description && (
            <p className="text-sm text-[#4E5563] mt-1 max-w-2xl">{group.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={() => setOtpModal(true)} className="btn-secondary">
            {t.admin.generateOtp}
          </button>
          <button
            type="button"
            onClick={() => {
              const firstQuiz = quizzes.find((q) => q.id === selectedQuizId) ?? quizzes[0];
              if (firstQuiz) {
                setSelectedQuizId(firstQuiz.id);
                setSessionTitle(`${group.code} — ${firstQuiz.title}`);
                setSelectedVariants([]);
                setAssignVariantTicket(false);
                const total = Math.max(1, firstQuiz.question_count ?? 1);
                setQuestionCount(Math.min(30, total));
              }
              setSessionModal(true);
            }}
            className="btn-primary"
          >
            {t.admin.launchSession}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Sessions Section */}
      <section className="space-y-4">
        <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
          {t.admin.sessionsInGroup} ({sessions.length})
        </h2>

        {loading ? (
          <div className="sheet rounded-lg p-8">
            <BrandLoader size="sm" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="sheet rounded-lg p-8 text-center text-sm text-[#4E5563]">
            {t.app.noData}
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="sheet rounded-lg p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F] font-medium">
                      {t.modes[s.mode]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-medium ${
                        s.status === 'active' || s.status === 'revealing'
                          ? 'bg-[#E5F2EC] text-[#1F6B48]'
                          : s.status === 'finished'
                            ? 'bg-[#EFEDE6] text-[#4E5563]'
                            : 'bg-[#E7EEF6] text-[#1D3557]'
                      }`}
                    >
                      {t.status[s.status]}
                    </span>
                    <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#F6F5F0] text-[#4E5563]">
                      {s.question_count ?? s.question_order.length} · {selectionShortLabel(s.question_selection_mode)}
                    </span>
                    {(s.question_range_start || s.question_range_end) && (
                      <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                        {t.admin.rangeBadge
                          .replace('{start}', String(s.question_range_start ?? 1))
                          .replace('{end}', String(s.question_range_end ?? '?'))}
                      </span>
                    )}
                    {s.selected_variants && s.selected_variants.length > 0 && (
                      <span className="font-mono-tabular px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                        {t.admin.variantLabel}: {s.selected_variants.join(', ')}
                      </span>
                    )}
                    {s.assign_variant_per_participant && (
                      <span className="px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                        {t.admin.ticketModeBadge}
                      </span>
                    )}
                    {s.randomize_per_participant && !s.assign_variant_per_participant && (
                      <span className="px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                        {t.admin.perStudentBadge}
                      </span>
                    )}
                    <span className="font-mono-tabular text-[#767D8A]">
                      {t.stats.participants}: {s.participant_count ?? 0}
                    </span>
                    <span className="text-[#767D8A]">·</span>
                    <span className="text-[#767D8A]">{formatDateTime(s.created_at, locale)}</span>
                  </div>
                  <div className="font-academic text-lg font-semibold text-[#181A1F]">
                    {s.title}
                  </div>
                  {s.quiz_title && <div className="text-xs text-[#4E5563]">{s.quiz_title}</div>}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenMonitor(s.id)}
                    className="btn-primary text-sm py-2 px-4"
                  >
                    {t.admin.openMonitor}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSession(s)}
                    className="btn-ghost text-xs text-[#9E2A2B] hover:bg-[#F8E8E8]"
                  >
                    {t.app.delete}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* OTP Codes Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.admin.otpsTitle} ({otps.length})
          </h2>
          <div className="flex items-center gap-2">
            {otps.length > 0 && (
              <button
                type="button"
                onClick={() => exportOtpsCsv(group.code, otps)}
                className="btn-secondary text-sm"
              >
                {t.admin.otpExportCsv}
              </button>
            )}
            <button type="button" onClick={() => setOtpModal(true)} className="btn-primary text-sm">
              {t.admin.generateOtp}
            </button>
          </div>
        </div>

        <div className="sheet rounded-lg p-4 sm:p-6 overflow-x-auto">
          {otps.length === 0 ? (
            <p className="text-sm text-[#767D8A] py-6 text-center">{t.app.noData}</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-xs uppercase tracking-wider text-[#767D8A]">
                  <th className="py-2.5 px-3 font-medium">{t.admin.otpCodeCol}</th>
                  <th className="py-2.5 px-3 font-medium">{t.admin.otpTypeCol}</th>
                  <th className="py-2.5 px-3 font-medium">{t.admin.otpAssignedCol}</th>
                  <th className="py-2.5 px-3 font-medium">{t.admin.otpUsageCol}</th>
                  <th className="py-2.5 px-3 font-medium">{t.admin.otpExpiresCol}</th>
                  <th className="py-2.5 px-3 font-medium">{t.admin.otpStatusCol}</th>
                  <th className="py-2.5 px-3 font-medium text-right"></th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {otps.map((o, idx) => {
                  const targetSession = sessions.find((s) => s.id === o.session_id);
                  return (
                    <tr
                      key={o.id}
                      className={idx % 2 === 0 ? 'bg-[#F8F7F3]' : 'bg-[#FFFFFF]'}
                    >
                      <td className="py-3 px-3 rounded-l-md">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-semibold tracking-wider text-[#181A1F]">
                            {o.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(o.id, o.code)}
                            className="text-xs px-2 py-0.5 rounded bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9] cursor-pointer"
                          >
                            {copiedId === o.id ? t.app.copied : t.app.copy}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#4E5563]">
                        {o.otp_type === 'shared' ? t.admin.otpTypeShared : t.admin.otpTypeSingle}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-sm text-[#181A1F]">
                          {o.assigned_student_name || o.label || (targetSession ? targetSession.title : t.admin.otpScopeAny)}
                        </div>
                        {o.assigned_student_id && (
                          <div className="text-xs font-mono-tabular text-[#767D8A]">
                            {o.assigned_student_id}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-[#181A1F]">
                        {o.used_count} / {o.max_uses ?? '∞'}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#4E5563]">
                        {formatDateTime(o.expires_at, locale)}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded ${
                            o.is_active
                              ? 'bg-[#E5F2EC] text-[#1F6B48]'
                              : 'bg-[#EFEDE6] text-[#767D8A]'
                          }`}
                        >
                          {o.is_active ? t.app.active : t.app.inactive}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right rounded-r-md whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleOtp(o)}
                          className="btn-ghost text-xs py-1 px-2"
                        >
                          {o.is_active ? t.admin.otpDeactivate : t.admin.otpActivate}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOtp(o.id)}
                          className="btn-ghost text-xs py-1 px-2 text-[#9E2A2B]"
                        >
                          {t.app.delete}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Permanent Group Student Roster */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.roster.title} ({roster.length})
              </h2>
              {rosterDbReady && !quizService.isDemo && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
                  {t.roster.dbSyncedBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-[#4E5563] mt-0.5">{t.roster.lead}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBulkRosterModal(true)}
              className="btn-secondary text-xs sm:text-sm"
            >
              {t.roster.bulkAddBtn}
            </button>
            {roster.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => exportGroupRosterCsv(group, roster)}
                  className="btn-secondary text-xs sm:text-sm"
                >
                  {t.roster.exportCsvBtn}
                </button>
                <button
                  type="button"
                  disabled={rosterBusy}
                  onClick={() => void handleClearRoster()}
                  className="btn-danger text-xs sm:text-sm"
                >
                  {t.roster.clearBtn}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="sheet rounded-lg p-4 sm:p-6 space-y-4">
          {!rosterDbReady && !quizService.isDemo && (
            <div className="rounded-md bg-[#F7EFE1] text-[#9A6316] px-4 py-2.5 text-xs leading-relaxed">
              {t.roster.localOnlyBanner}
            </div>
          )}

          {/* Inline Single Student Add Form */}
          <form onSubmit={handleAddSingleStudent} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={newStudentName}
              onChange={(e) => setNewStudentName(e.target.value)}
              placeholder={t.roster.namePlaceholder}
              className="field-input text-sm sm:col-span-6"
            />
            <input
              type="text"
              value={newStudentId}
              onChange={(e) => setNewStudentId(e.target.value)}
              placeholder={t.roster.idPlaceholder}
              className="field-input font-mono-tabular text-sm sm:col-span-4"
            />
            <button
              type="submit"
              disabled={rosterBusy || !newStudentName.trim()}
              className="btn-primary text-sm sm:col-span-2"
            >
              {t.roster.addOneBtn}
            </button>
          </form>

          {roster.length > 6 && (
            <input
              type="search"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder={t.roster.searchPlaceholder}
              className="field-input text-sm max-w-sm"
            />
          )}

          {roster.length === 0 ? (
            <p className="text-sm text-[#767D8A] py-4">{t.roster.emptyDesc}</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-[360px] overflow-y-auto pr-1">
              {filteredRoster.map((st, idx) => (
                <div
                  key={st.id}
                  className="surface-inset rounded-md px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs text-[#767D8A]">{idx + 1}.</span>
                      <span className="text-sm font-medium text-[#181A1F] truncate">
                        {st.full_name}
                      </span>
                    </div>
                    {st.student_identifier && (
                      <div className="font-mono-tabular text-xs text-[#767D8A] pl-5">
                        {st.student_identifier}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={rosterBusy}
                    onClick={() => void handleDeleteRosterStudent(st)}
                    className="btn-ghost text-xs py-1 px-2 text-[#9E2A2B] shrink-0"
                  >
                    {t.app.delete}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bulk Roster Paste Modal */}
      <Modal
        open={bulkRosterModal}
        onClose={() => setBulkRosterModal(false)}
        title={t.roster.bulkModalTitle}
      >
        <form onSubmit={handleBulkAddRoster} className="space-y-4">
          <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">
            {t.roster.bulkModalLead}
          </p>
          <textarea
            rows={8}
            value={bulkRosterText}
            onChange={(e) => setBulkRosterText(e.target.value)}
            placeholder={t.roster.bulkPlaceholder}
            className="field-input font-mono-tabular text-xs resize-y"
          />
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="font-mono-tabular text-xs text-[#4E5563]">
              {t.roster.parsedCountLabel.replace(
                '{count}',
                String(parseRosterLines(bulkRosterText).length)
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkRosterModal(false)}
                className="btn-secondary text-sm"
              >
                {t.app.cancel}
              </button>
              <button
                type="submit"
                disabled={rosterBusy || parseRosterLines(bulkRosterText).length === 0}
                className="btn-primary text-sm"
              >
                {rosterBusy ? t.app.saving : t.roster.bulkImportSubmit}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Launch Session Modal */}
      <Modal
        open={sessionModal}
        onClose={() => setSessionModal(false)}
        title={t.admin.launchSession}
      >
        <form onSubmit={handleCreateSession} className="space-y-5">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2">
              {t.admin.selectQuiz}
            </label>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {quizzes.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setSelectedQuizId(q.id);
                    setSessionTitle(`${group.code} — ${q.title}`);
                    setSelectedVariants([]);
                    setAssignVariantTicket(false);
                    const total = Math.max(1, q.question_count ?? 1);
                    setRangeStart(1);
                    setRangeEnd(total);
                    setQuestionCount(Math.min(30, total));
                  }}
                  className={`w-full text-left rounded-md p-3.5 transition-colors cursor-pointer ${
                    selectedQuizId === q.id
                      ? 'bg-[#E7EEF6] text-[#181A1F]'
                      : 'bg-[#F6F5F0] text-[#4E5563] hover:bg-[#EFEDE6]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-[#181A1F]">{q.title}</span>
                    <span className="font-mono-tabular text-xs text-[#4E5563]">
                      {q.question_count ?? 0} {t.admin.questionsHeading.toLowerCase()}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.sessionTitle}
            </label>
            <input
              type="text"
              required
              value={sessionTitle}
              onChange={(e) => setSessionTitle(e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2">
              {t.admin.sessionMode}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['sync', 'self_paced'] as SessionMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSessionMode(m)}
                  className={`text-left rounded-md p-4 cursor-pointer transition-colors ${
                    sessionMode === m ? 'bg-[#E7EEF6]' : 'bg-[#F6F5F0] hover:bg-[#EFEDE6]'
                  }`}
                >
                  <div className="text-sm font-semibold text-[#181A1F]">{t.modes[m]}</div>
                  <div className="text-xs text-[#4E5563] mt-1 leading-relaxed">
                    {m === 'sync' ? t.modes.syncDesc : t.modes.selfPacedDesc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Question Count, Variants & 3 Selection Modes */}
          {selectedQuiz && (selectedQuiz.question_count ?? 0) > 0 && (
            <div className="surface-inset rounded-md p-4 space-y-4">
              {variantEntries.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                    {t.admin.variantsHeading}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVariants([]);
                        const total = Math.max(1, selectedQuiz.question_count ?? 30);
                        setRangeStart(1);
                        setRangeEnd(total);
                        setQuestionCount(Math.min(30, total));
                      }}
                      className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                        selectedVariants.length === 0
                          ? 'bg-[#1D3557] text-[#FFFFFF]'
                          : 'bg-[#FFFFFF] text-[#4E5563] hover:bg-[#E7EEF6]'
                      }`}
                    >
                      {t.admin.allVariantsMix} ({selectedQuiz.question_count ?? 0})
                    </button>
                    {variantEntries.map(([vName, vCount]) => {
                      const active = selectedVariants.includes(vName);
                      return (
                        <button
                          key={vName}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? selectedVariants.filter((x) => x !== vName)
                              : [...selectedVariants, vName];
                            setSelectedVariants(next);
                            const nextPool =
                              next.length === 0
                                ? selectedQuiz.question_count ?? 30
                                : variantEntries
                                    .filter(([vn]) => next.includes(vn))
                                    .reduce((s, [, c]) => s + c, 0);
                            setRangeStart(1);
                            setRangeEnd(Math.max(1, nextPool));
                            setQuestionCount(next.length === 1 ? vCount : Math.min(30, nextPool));
                          }}
                          className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#1D3557] text-[#FFFFFF]'
                              : 'bg-[#FFFFFF] text-[#4E5563] hover:bg-[#E7EEF6]'
                          }`}
                        >
                          {t.admin.variantLabel} {vName} ({vCount})
                        </button>
                      );
                    })}
                  </div>

                  {ticketModeEligible && (
                    <div className="bg-[#FFFFFF] rounded-md p-1">
                      <ToggleSwitch
                        checked={assignVariantTicket}
                        onChange={(checked) => {
                          setAssignVariantTicket(checked);
                          if (checked && activeVariants.length > 0) {
                            const minPerTicket = Math.min(...activeVariants.map(([, c]) => c));
                            setQuestionCount(minPerTicket);
                          }
                        }}
                        label={t.admin.assignVariantTicket}
                        description={t.admin.assignVariantTicketDesc}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Studied Question Range (e.g. 1..90) */}
              <QuestionRangePicker
                poolMax={maxBankQuestions}
                rangeStart={safeRangeStart}
                rangeEnd={safeRangeEnd}
                onChangeRange={(s, e) => {
                  setRangeStart(s);
                  setRangeEnd(e);
                }}
                surfaceClass="bg-[#FFFFFF]"
              />

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                  {t.admin.questionCountLabel}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    min={1}
                    max={rangedPoolMax}
                    required
                    value={questionCount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setQuestionCount(Number.isFinite(val) ? val : 1);
                    }}
                    className="field-input bg-[#FFFFFF] font-mono-tabular w-28"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[10, 20, 30, 40, 50, 100]
                      .filter((n) => n < rangedPoolMax)
                      .map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setQuestionCount(preset)}
                          className={`px-2.5 py-1.5 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                            clampedCount === preset
                              ? 'bg-[#1D3557] text-[#FFFFFF]'
                              : 'bg-[#FFFFFF] text-[#4E5563] hover:bg-[#E7EEF6]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={() => setQuestionCount(rangedPoolMax)}
                      className={`px-2.5 py-1.5 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                        clampedCount === rangedPoolMax
                          ? 'bg-[#1D3557] text-[#FFFFFF]'
                          : 'bg-[#FFFFFF] text-[#4E5563] hover:bg-[#E7EEF6]'
                      }`}
                    >
                      {t.admin.allQuestionsPreset} ({rangedPoolMax})
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#767D8A] mt-1.5">
                  {t.admin.questionCountHint.replace(/\{max\}/g, String(rangedPoolMax))}
                </p>
              </div>

              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2">
                  {t.admin.selectionModeLabel}
                </div>
                <div className="space-y-2">
                  {(
                    [
                      {
                        id: 'random_all' as QuestionSelectionMode,
                        title: t.admin.selRandomAll
                          .replace('{start}', String(safeRangeStart))
                          .replace('{end}', String(safeRangeEnd))
                          .replace('{count}', String(clampedCount)),
                        desc: t.admin.selRandomAllDesc
                          .replace('{start}', String(safeRangeStart))
                          .replace('{end}', String(safeRangeEnd))
                          .replace('{count}', String(clampedCount)),
                      },
                      {
                        id: 'range_ordered' as QuestionSelectionMode,
                        title: t.admin.selRangeOrdered
                          .replace('{start}', String(safeRangeStart))
                          .replace('{takeEnd}', String(takeEnd)),
                        desc: t.admin.selRangeOrderedDesc
                          .replace('{start}', String(safeRangeStart))
                          .replace('{takeEnd}', String(takeEnd)),
                      },
                      {
                        id: 'range_shuffled' as QuestionSelectionMode,
                        title: t.admin.selRangeShuffled
                          .replace('{start}', String(safeRangeStart))
                          .replace('{takeEnd}', String(takeEnd)),
                        desc: t.admin.selRangeShuffledDesc
                          .replace('{start}', String(safeRangeStart))
                          .replace('{takeEnd}', String(takeEnd)),
                      },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectionMode(opt.id)}
                      className={`w-full text-left rounded-md p-3.5 cursor-pointer transition-colors ${
                        selectionMode === opt.id
                          ? 'bg-[#E7EEF6]'
                          : 'bg-[#FFFFFF] hover:bg-[#EFEDE6]'
                      }`}
                    >
                      <div className="text-sm font-semibold text-[#181A1F]">{opt.title}</div>
                      <div className="text-xs text-[#4E5563] mt-0.5 leading-relaxed">
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {sessionMode === 'self_paced' &&
                !effectiveTicketMode &&
                selectionMode !== 'range_ordered' && (
                  <div className="bg-[#FFFFFF] rounded-md p-1">
                    <ToggleSwitch
                      checked={randomizePerStudent}
                      onChange={setRandomizePerStudent}
                      label={t.admin.randomizePerStudent}
                      description={t.admin.randomizePerStudentDesc}
                    />
                  </div>
                )}
            </div>
          )}

          {sessionMode === 'sync' && (
            <div className="space-y-3">
              <ToggleSwitch
                checked={allowStudentStart}
                onChange={setAllowStudentStart}
                label={t.admin.allowStudentStart}
              />
              {allowStudentStart && (
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                    {t.admin.minReady}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={minReady}
                    onChange={(e) => setMinReady(Math.max(1, Number(e.target.value)))}
                    className="field-input font-mono-tabular w-32"
                  />
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <ToggleSwitch
              checked={limitDuration}
              onChange={setLimitDuration}
              label={t.admin.limitSessionDuration}
            />
            {limitDuration && (
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                  {t.admin.closesAt}
                </label>
                <input
                  type="datetime-local"
                  value={closesAtLocal}
                  onChange={(e) => setClosesAtLocal(e.target.value)}
                  className="field-input font-mono-tabular"
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => setSessionModal(false)} className="btn-secondary">
              {t.app.cancel}
            </button>
            <button
              type="submit"
              disabled={creatingSession || !selectedQuizId}
              className="btn-primary"
            >
              {creatingSession ? t.app.saving : t.admin.createSession}
            </button>
          </div>
        </form>
      </Modal>

      {/* Generate OTP Modal */}
      <Modal open={otpModal} onClose={() => setOtpModal(false)} title={t.admin.generateOtp}>
        <form onSubmit={handleGenerateOtps} className="space-y-5">
          <div className="inline-flex bg-[#EFEDE6] p-1 rounded-md gap-1 w-full">
            {(['shared', 'single_use'] as OtpType[]).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setOtpType(kind)}
                className={`flex-1 py-2 px-3 rounded text-sm font-medium cursor-pointer transition-colors ${
                  otpType === kind
                    ? 'bg-[#FFFFFF] text-[#181A1F]'
                    : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                {kind === 'shared' ? t.admin.otpTypeShared : t.admin.otpTypeSingle}
              </button>
            ))}
          </div>

          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2">
              {t.admin.otpScope}
            </div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              <button
                type="button"
                onClick={() => setOtpSessionId('')}
                className={`w-full text-left px-3.5 py-2.5 rounded-md text-sm cursor-pointer ${
                  otpSessionId === '' ? 'bg-[#E7EEF6] text-[#181A1F] font-medium' : 'bg-[#F6F5F0] text-[#4E5563]'
                }`}
              >
                {t.admin.otpScopeAny}
              </button>
              {sessions
                .filter((s) => s.status !== 'finished')
                .map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setOtpSessionId(s.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-md text-sm cursor-pointer ${
                      otpSessionId === s.id
                        ? 'bg-[#E7EEF6] text-[#181A1F] font-medium'
                        : 'bg-[#F6F5F0] text-[#4E5563]'
                    }`}
                  >
                    {s.title} ({t.modes[s.mode]})
                  </button>
                ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.otpLabel}
              </label>
              <input
                type="text"
                value={otpLabel}
                onChange={(e) => setOtpLabel(e.target.value)}
                className="field-input"
              />
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.otpExpiresHours}
              </label>
              <input
                type="number"
                min={1}
                value={otpExpiresHours}
                onChange={(e) => setOtpExpiresHours(e.target.value)}
                placeholder={t.admin.otpExpiresPlaceholder}
                className="field-input font-mono-tabular"
              />
            </div>
          </div>

          {otpType === 'shared' ? (
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.otpMaxUses}
              </label>
              <input
                type="number"
                min={1}
                value={otpMaxUses}
                onChange={(e) => setOtpMaxUses(e.target.value)}
                placeholder={t.admin.otpMaxUsesPlaceholder}
                className="field-input font-mono-tabular"
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                  {t.admin.otpBatchCount}
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={otpBatchCount}
                  onChange={(e) => setOtpBatchCount(Math.max(1, Number(e.target.value)))}
                  disabled={otpRoster.trim().length > 0}
                  className="field-input font-mono-tabular w-36"
                />
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                    {t.admin.otpRosterLabel}
                  </label>
                  {roster.length > 0 && (
                    <button
                      type="button"
                      onClick={handleFillOtpFromRoster}
                      className="text-xs font-semibold px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557] hover:bg-[#D5E2F0] cursor-pointer transition-colors"
                    >
                      {t.roster.fillOtpBtn.replace('{count}', String(roster.length))}
                    </button>
                  )}
                </div>
                <textarea
                  rows={5}
                  value={otpRoster}
                  onChange={(e) => setOtpRoster(e.target.value)}
                  placeholder={t.admin.otpRosterPlaceholder}
                  className="field-input font-mono-tabular text-xs resize-y"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => setOtpModal(false)} className="btn-secondary">
              {t.app.cancel}
            </button>
            <button type="submit" disabled={generatingOtp} className="btn-primary">
              {generatingOtp ? t.app.saving : t.admin.generateOtp}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
