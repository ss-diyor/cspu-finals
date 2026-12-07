import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  LiveGameAnalytics,
  LiveGameSummary,
  Locale,
  QuizSession,
  SessionStatistics,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
import {
  CertificateSheet,
  type CertificateData,
  type CertificateTemplate,
} from '../../components/CertificateSheet';

type CertSourceMode = 'session' | 'live' | 'manual';

interface RecipientRecord {
  id: string;
  name: string;
  group: string;
  subject: string;
  score: string;
  grade: string;
  place: 1 | 2 | 3;
  serial: string;
  meta: string;
}

const SIGNATORIES_KEY = 'cspu_finals_cert_signatories_v1';

interface SavedSignatories {
  sig1Name: string;
  sig1Role: string;
  sig2Name: string;
  sig2Role: string;
}

function readSavedSignatories(): SavedSignatories {
  try {
    const raw = localStorage.getItem(SIGNATORIES_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<SavedSignatories>;
      return {
        sig1Name: p.sig1Name ?? 'prof. A. Xolmatov',
        sig1Role: p.sig1Role ?? 'Kafedra mudiri',
        sig2Name: p.sig2Name ?? 'D. Sultonov',
        sig2Role: p.sig2Role ?? 'Fan oʻqituvchisi',
      };
    }
  } catch {
    // ignore
  }
  return {
    sig1Name: 'prof. A. Xolmatov',
    sig1Role: 'Kafedra mudiri',
    sig2Name: 'D. Sultonov',
    sig2Role: 'Fan oʻqituvchisi',
  };
}

function todayFormatted(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${now.getFullYear()}`;
}

function gradeBadgeFromAccuracy(pct: number, lang: Locale): string {
  if (pct >= 86) {
    return lang === 'en' ? 'A (Excellent)' : lang === 'ru' ? '5 (Отлично)' : 'A (Aʼlo)';
  }
  if (pct >= 71) {
    return lang === 'en' ? 'B (Good)' : lang === 'ru' ? '4 (Хорошо)' : 'B (Yaxshi)';
  }
  if (pct >= 56) {
    return lang === 'en' ? 'C (Satisfactory)' : lang === 'ru' ? '3 (Удовл.)' : 'C (Qoniqarli)';
  }
  return `${pct}%`;
}

export const CertificatesTab: React.FC = () => {
  const { t, locale, errorText } = useI18n();

  const [sourceMode, setSourceMode] = useState<CertSourceMode>('session');
  const [template, setTemplate] = useState<CertificateTemplate>('academic');
  const [certLang, setCertLang] = useState<Locale>(locale);

  // Remote sources
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [sessionStats, setSessionStats] = useState<SessionStatistics | null>(null);
  const [minAccuracy, setMinAccuracy] = useState<number>(86);

  const [selectedLivePin, setSelectedLivePin] = useState<string>('');
  const [liveAnalytics, setLiveAnalytics] = useState<LiveGameAnalytics | null>(null);
  const [liveTopLimit, setLiveTopLimit] = useState<number>(3);

  // Selection & preview
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);

  // Shared signatories & date
  const [signatories, setSignatories] = useState<SavedSignatories>(readSavedSignatories);
  const [certDate, setCertDate] = useState<string>(todayFormatted);

  // Manual mode fields (identical studio capability to the standalone HTML demo)
  const [manualPlace, setManualPlace] = useState<1 | 2 | 3>(1);
  const [manualName, setManualName] = useState('Sultonova Madina Akbarovna');
  const [manualGroup, setManualGroup] = useState('XTA-26/5');
  const [manualSubject, setManualSubject] = useState('Umumiy Pedagogika — Yakuniy Nazorat');
  const [manualScore, setManualScore] = useState('96% (29 / 30)');
  const [manualGrade, setManualGrade] = useState('A (Aʼlo)');
  const [manualSerial, setManualSerial] = useState('CSPU-2026-0482');

  // Batch print state
  const [printBatch, setPrintBatch] = useState<CertificateData[]>([]);

  // Preview auto-scaling
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(0.72);

  useEffect(() => {
    try {
      localStorage.setItem(SIGNATORIES_KEY, JSON.stringify(signatories));
    } catch {
      // ignore
    }
  }, [signatories]);

  // Measure preview viewport width cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(280, el.clientWidth - 8);
      setScale(Math.min(1, w / 1122));
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load sessions & Live Arena lists
  const loadSources = useCallback(async () => {
    setLoadingLists(true);
    setError(null);
    try {
      const [sList, lList] = await Promise.all([
        quizService.listSessions(),
        quizService.listLiveGames(),
      ]);
      setSessions(sList);
      setLiveGames(lList);
      if (sList.length > 0 && !selectedSessionId) {
        setSelectedSessionId(sList[0].id);
      }
      if (lList.length > 0 && !selectedLivePin) {
        setSelectedLivePin(lList[0].pin);
      }
      if (sList.length === 0 && lList.length === 0) {
        setSourceMode('manual');
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoadingLists(false);
    }
  }, [errorText, selectedLivePin, selectedSessionId]);

  useEffect(() => {
    void loadSources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load selected OTP session statistics
  useEffect(() => {
    if (sourceMode !== 'session' || !selectedSessionId) return;
    let active = true;
    setLoadingDetail(true);
    setError(null);
    void quizService
      .getSessionStatistics(selectedSessionId)
      .then((stats) => {
        if (active) setSessionStats(stats);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [sourceMode, selectedSessionId, errorText]);

  // Load selected Live Arena analytics
  useEffect(() => {
    if (sourceMode !== 'live' || !selectedLivePin) return;
    let active = true;
    setLoadingDetail(true);
    setError(null);
    void quizService
      .liveGetAnalytics(selectedLivePin)
      .then((analytics) => {
        if (active) setLiveAnalytics(analytics);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [sourceMode, selectedLivePin, errorText]);

  // Derive recipients list for Session or Live Arena
  const recipients = useMemo<RecipientRecord[]>(() => {
    const year = new Date().getFullYear();
    if (sourceMode === 'session' && sessionStats) {
      const code = sessionStats.group_code || sessionStats.group_name || 'CSPU';
      const subject = sessionStats.quiz_title || sessionStats.session_title;
      return sessionStats.leaderboard
        .filter((row) => row.accuracy_pct >= minAccuracy)
        .map((row, idx) => ({
          id: row.participant_id,
          name: row.display_name,
          group: code,
          subject,
          score: `${row.accuracy_pct}% (${row.correct_count} / ${row.total_questions})`,
          grade: gradeBadgeFromAccuracy(row.accuracy_pct, certLang),
          place: (Math.min(3, Math.max(1, row.rank)) as 1 | 2 | 3),
          serial: `CSPU-${year}-${String(idx + 1).padStart(3, '0')}`,
          meta: `${row.accuracy_pct}% · ${row.correct_count}/${row.total_questions}`,
        }));
    }
    if (sourceMode === 'live' && liveAnalytics) {
      const rows =
        liveTopLimit > 0
          ? liveAnalytics.leaderboard.slice(0, liveTopLimit)
          : liveAnalytics.leaderboard;
      return rows.map((row, idx) => ({
        id: row.id,
        name: row.nickname,
        group: `PIN ${liveAnalytics.pin}`,
        subject: liveAnalytics.title,
        score: `${row.score.toLocaleString()} ${certLang === 'en' ? 'pts' : certLang === 'ru' ? 'б.' : 'ball'}`,
        grade: `${row.accuracy_pct}% · ${row.correct_count}/${liveAnalytics.total_questions}`,
        place: (Math.min(3, Math.max(1, row.rank)) as 1 | 2 | 3),
        serial: `LIVE-${liveAnalytics.pin}-${String(idx + 1).padStart(2, '0')}`,
        meta: `#${row.rank} · ${row.score.toLocaleString()}`,
      }));
    }
    return [];
  }, [sourceMode, sessionStats, minAccuracy, liveAnalytics, liveTopLimit, certLang]);

  // Auto-select all qualifying recipients whenever source/filter updates
  useEffect(() => {
    if (sourceMode === 'manual') return;
    setCheckedIds(new Set(recipients.map((r) => r.id)));
    setPreviewId(recipients[0]?.id ?? null);
  }, [sourceMode, recipients]);

  const toCertData = useCallback(
    (rec: RecipientRecord): CertificateData => ({
      template,
      lang: certLang,
      place: rec.place,
      name: rec.name,
      group: rec.group,
      subject: rec.subject,
      score: rec.score,
      grade: rec.grade,
      date: certDate,
      sig1Name: signatories.sig1Name,
      sig1Role: signatories.sig1Role,
      sig2Name: signatories.sig2Name,
      sig2Role: signatories.sig2Role,
      serial: rec.serial,
    }),
    [template, certLang, certDate, signatories]
  );

  const activePreviewData: CertificateData = useMemo(() => {
    if (sourceMode !== 'manual') {
      const picked = recipients.find((r) => r.id === previewId) ?? recipients[0];
      if (picked) return toCertData(picked);
    }
    return {
      template,
      lang: certLang,
      place: manualPlace,
      name: manualName,
      group: manualGroup,
      subject: manualSubject,
      score: manualScore,
      grade: manualGrade,
      date: certDate,
      sig1Name: signatories.sig1Name,
      sig1Role: signatories.sig1Role,
      sig2Name: signatories.sig2Name,
      sig2Role: signatories.sig2Role,
      serial: manualSerial,
    };
  }, [
    sourceMode,
    recipients,
    previewId,
    toCertData,
    template,
    certLang,
    manualPlace,
    manualName,
    manualGroup,
    manualSubject,
    manualScore,
    manualGrade,
    certDate,
    signatories,
    manualSerial,
  ]);

  const triggerCertificatePrint = (items: CertificateData[]) => {
    if (items.length === 0) return;
    setPrintBatch(items);
    document.documentElement.setAttribute('data-print-mode', 'certificate');

    const cleanup = () => {
      document.documentElement.removeAttribute('data-print-mode');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    }, 120);
  };

  const handlePrintCurrent = () => {
    triggerCertificatePrint([activePreviewData]);
  };

  const handlePrintSelectedBatch = () => {
    const selected = recipients.filter((r) => checkedIds.has(r.id)).map(toCertData);
    triggerCertificatePrint(selected);
  };

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyManualPreset = (kind: 'exam' | 'arena' | 'honor') => {
    if (kind === 'exam') {
      setTemplate('academic');
      setManualName('Sultonova Madina Akbarovna');
      setManualGroup('XTA-26/5');
      setManualSubject('Umumiy Pedagogika — Yakuniy Nazorat #2');
      setManualScore('96% (29 / 30)');
      setManualGrade('A (Aʼlo)');
      setManualSerial('CSPU-2026-0482');
    } else if (kind === 'arena') {
      setTemplate('arena');
      setManualPlace(1);
      setManualName('Karimov Jasur Bekzodovich');
      setManualGroup('XTA-26/5');
      setManualSubject('Konstitutsiya va Huquq — Live Arena');
      setManualScore('24 850 ball');
      setManualGrade('12 ketma-ket');
      setManualSerial('LIVE-2026-4253');
    } else {
      setTemplate('swiss');
      setManualName('Raximova Nilufar Rustamovna');
      setManualGroup('INF-25/2');
      setManualSubject('Taʼlimda Axborot Texnologiyalari — Yakuniy Sinov');
      setManualScore('100% (30 / 30)');
      setManualGrade('Eng yuqori guruh natijasi');
      setManualSerial('CSPU-2026-0911');
    }
  };

  const selectedBatchCount = recipients.filter((r) => checkedIds.has(r.id)).length;

  return (
    <>
      {/* Hidden Screen-Only Print Portal — renders exact A4 Landscape pages during window.print() */}
      {printBatch.length > 0 && (
        <div className="cert-print-stack hidden">
          {printBatch.map((item, idx) => (
            <div key={`${item.serial}-${idx}`} className="cert-print-page">
              <CertificateSheet data={item} />
            </div>
          ))}
        </div>
      )}

      {/* Interactive Studio Workspace (automatically hidden on print) */}
      <div className="no-print space-y-6">
        {/* Header Row */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.certificates.pageTitle}
            </h1>
            <p className="text-sm text-[#4E5563] mt-1 max-w-2xl leading-relaxed">
              {t.certificates.pageLead}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LiquidSegmentedControl<Locale>
              value={certLang}
              onChange={setCertLang}
              options={[
                { value: 'uz', label: 'UZ' },
                { value: 'en', label: 'EN' },
                { value: 'ru', label: 'RU' },
              ]}
              className="inline-flex gap-0.5"
              itemClassName="px-2.5 py-1.5 text-xs font-mono-tabular font-semibold"
            />

            <button
              type="button"
              onClick={handlePrintCurrent}
              className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
            >
              {t.certificates.printSingleBtn}
            </button>

            {sourceMode !== 'manual' && selectedBatchCount > 0 && (
              <button
                type="button"
                onClick={handlePrintSelectedBatch}
                className="btn-primary text-xs sm:text-sm py-2 px-4"
              >
                {t.certificates.printBatchBtn.replace('{count}', String(selectedBatchCount))}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {/* Source Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LiquidSegmentedControl<CertSourceMode>
            value={sourceMode}
            onChange={(next) => {
              setSourceMode(next);
              if (next === 'live') setTemplate('arena');
              else if (next === 'session' && template === 'arena') setTemplate('academic');
            }}
            options={[
              { value: 'session', label: t.certificates.srcSession },
              { value: 'live', label: t.certificates.srcLive },
              { value: 'manual', label: t.certificates.srcManual },
            ]}
            className="inline-flex gap-1"
            itemClassName="px-3.5 py-2 text-xs sm:text-sm font-semibold"
          />
        </div>

        {/* Studio Main 2-Column Layout */}
        <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5 items-start">
          {/* Left Control Column */}
          <div className="sheet rounded-xl p-5 space-y-5">
            {/* Template Chooser */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#767D8A]">
                {t.certificates.templateHeading}
              </div>
              <div className="space-y-2">
                {(
                  [
                    {
                      id: 'academic' as const,
                      title: t.certificates.tplAcademic,
                      desc: t.certificates.tplAcademicDesc,
                    },
                    {
                      id: 'arena' as const,
                      title: t.certificates.tplArena,
                      desc: t.certificates.tplArenaDesc,
                    },
                    {
                      id: 'swiss' as const,
                      title: t.certificates.tplSwiss,
                      desc: t.certificates.tplSwissDesc,
                    },
                  ]
                ).map((item) => {
                  const active = template === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTemplate(item.id)}
                      className={`w-full text-left rounded-xl p-3 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#1D3557] text-[#FFFFFF]'
                          : 'bg-[#F6F5F0] text-[#181A1F] hover:bg-[#EFEDE6]'
                      }`}
                    >
                      <div className="text-xs sm:text-sm font-semibold">{item.title}</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          active ? 'text-[#FFFFFF]/80' : 'text-[#767D8A]'
                        }`}
                      >
                        {item.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Source-Specific Controls */}
            {loadingLists ? (
              <div className="py-6">
                <BrandLoader size="sm" />
              </div>
            ) : sourceMode === 'session' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#767D8A] mb-1.5">
                    {t.certificates.selectSessionLabel}
                  </label>
                  <div className="relative">
                    <select
                      value={selectedSessionId}
                      onChange={(e) => setSelectedSessionId(e.target.value)}
                      className="field-input text-xs sm:text-sm py-2 pr-8 cursor-pointer"
                    >
                      {sessions.length === 0 ? (
                        <option value="">{t.app.noData}</option>
                      ) : (
                        sessions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.group_name ? `[${s.group_name}] ` : ''}
                            {s.title}
                          </option>
                        ))
                      )}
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

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#767D8A]">
                    {t.certificates.thresholdLabel}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { val: 90, label: '90%+' },
                      { val: 86, label: '86%+ (Aʼlo)' },
                      { val: 71, label: '71%+' },
                      { val: 0, label: t.app.all },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setMinAccuracy(opt.val)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          minAccuracy === opt.val
                            ? 'bg-[#1D3557] text-[#FFFFFF]'
                            : 'bg-[#EFEDE6] text-[#4E5563]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : sourceMode === 'live' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#767D8A] mb-1.5">
                    {t.certificates.selectLiveLabel}
                  </label>
                  <div className="relative">
                    <select
                      value={selectedLivePin}
                      onChange={(e) => setSelectedLivePin(e.target.value)}
                      className="field-input text-xs sm:text-sm py-2 pr-8 cursor-pointer"
                    >
                      {liveGames.length === 0 ? (
                        <option value="">{t.app.noData}</option>
                      ) : (
                        liveGames.map((g) => (
                          <option key={g.pin} value={g.pin}>
                            PIN {g.pin} · {g.title}
                          </option>
                        ))
                      )}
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

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#767D8A]">
                    {t.certificates.topCountLabel}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { val: 3, label: 'Top 3 (Podium)' },
                      { val: 5, label: 'Top 5' },
                      { val: 0, label: t.app.all },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setLiveTopLimit(opt.val)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          liveTopLimit === opt.val
                            ? 'bg-[#1D3557] text-[#FFFFFF]'
                            : 'bg-[#EFEDE6] text-[#4E5563]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Manual Studio Fields */
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyManualPreset('exam')}
                    className="px-2.5 py-1 rounded-full bg-[#E7EEF6] text-[#1D3557] text-[11px] font-semibold cursor-pointer"
                  >
                    {t.certificates.sampleExam}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyManualPreset('arena')}
                    className="px-2.5 py-1 rounded-full bg-[#E7EEF6] text-[#1D3557] text-[11px] font-semibold cursor-pointer"
                  >
                    {t.certificates.sampleArena}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyManualPreset('honor')}
                    className="px-2.5 py-1 rounded-full bg-[#E7EEF6] text-[#1D3557] text-[11px] font-semibold cursor-pointer"
                  >
                    {t.certificates.sampleHonor}
                  </button>
                </div>

                {template === 'arena' && (
                  <div className="flex gap-1.5">
                    {([1, 2, 3] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setManualPlace(p)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          manualPlace === p
                            ? 'bg-[#1D3557] text-[#FFFFFF]'
                            : 'bg-[#EFEDE6] text-[#4E5563]'
                        }`}
                      >
                        #{p}
                      </button>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                    {t.certificates.fieldName}
                  </label>
                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className="field-input text-xs sm:text-sm py-2"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                      {t.certificates.fieldGroup}
                    </label>
                    <input
                      type="text"
                      value={manualGroup}
                      onChange={(e) => setManualGroup(e.target.value)}
                      className="field-input text-xs sm:text-sm py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                      {t.certificates.fieldScore}
                    </label>
                    <input
                      type="text"
                      value={manualScore}
                      onChange={(e) => setManualScore(e.target.value)}
                      className="field-input text-xs sm:text-sm py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                    {t.certificates.fieldSubject}
                  </label>
                  <input
                    type="text"
                    value={manualSubject}
                    onChange={(e) => setManualSubject(e.target.value)}
                    className="field-input text-xs sm:text-sm py-2"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                      {t.certificates.fieldGrade}
                    </label>
                    <input
                      type="text"
                      value={manualGrade}
                      onChange={(e) => setManualGrade(e.target.value)}
                      className="field-input text-xs sm:text-sm py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                      {t.certificates.fieldSerial}
                    </label>
                    <input
                      type="text"
                      value={manualSerial}
                      onChange={(e) => setManualSerial(e.target.value)}
                      className="field-input font-mono-tabular text-xs sm:text-sm py-2"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Recipients Checklist (Session / Live Arena modes) */}
            {sourceMode !== 'manual' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#767D8A]">
                    {t.certificates.recipientsHeading} ({recipients.length})
                  </div>
                  {recipients.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCheckedIds((prev) =>
                          prev.size === recipients.length
                            ? new Set()
                            : new Set(recipients.map((r) => r.id))
                        )
                      }
                      className="text-[11px] font-semibold text-[#1D3557] bg-transparent p-0 cursor-pointer"
                    >
                      {checkedIds.size === recipients.length
                        ? t.certificates.deselectAll
                        : t.certificates.selectAll}
                    </button>
                  )}
                </div>

                {loadingDetail ? (
                  <div className="py-5">
                    <BrandLoader size="sm" />
                  </div>
                ) : recipients.length === 0 ? (
                  <div className="surface-subtle rounded-xl p-4 text-xs text-[#767D8A] text-center">
                    {t.certificates.emptyRecipients}
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                    {recipients.map((rec) => {
                      const isPreview = rec.id === (previewId ?? recipients[0]?.id);
                      const isChecked = checkedIds.has(rec.id);
                      return (
                        <div
                          key={rec.id}
                          onClick={() => setPreviewId(rec.id)}
                          className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isPreview
                              ? 'bg-[#E7EEF6] text-[#181A1F]'
                              : 'bg-[#F6F5F0] hover:bg-[#EFEDE6]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => toggleChecked(rec.id)}
                              className="w-4 h-4 accent-[#1D3557] cursor-pointer shrink-0"
                            />
                            <span className="text-xs font-semibold truncate text-[#181A1F]">
                              {rec.name}
                            </span>
                          </div>
                          <span className="font-mono-tabular text-[11px] text-[#4E5563] shrink-0">
                            {rec.meta}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Shared Signatories & Date */}
            <div className="surface-subtle rounded-xl p-3.5 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#767D8A]">
                {t.certificates.signatoriesHeading}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={signatories.sig1Name}
                  onChange={(e) =>
                    setSignatories((p) => ({ ...p, sig1Name: e.target.value }))
                  }
                  placeholder={t.certificates.sig1Placeholder}
                  className="field-input bg-[#FFFFFF] text-xs py-1.5"
                />
                <input
                  type="text"
                  value={signatories.sig1Role}
                  onChange={(e) =>
                    setSignatories((p) => ({ ...p, sig1Role: e.target.value }))
                  }
                  placeholder={t.certificates.rolePlaceholder}
                  className="field-input bg-[#FFFFFF] text-xs py-1.5"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={signatories.sig2Name}
                  onChange={(e) =>
                    setSignatories((p) => ({ ...p, sig2Name: e.target.value }))
                  }
                  placeholder={t.certificates.sig2Placeholder}
                  className="field-input bg-[#FFFFFF] text-xs py-1.5"
                />
                <input
                  type="text"
                  value={signatories.sig2Role}
                  onChange={(e) =>
                    setSignatories((p) => ({ ...p, sig2Role: e.target.value }))
                  }
                  placeholder={t.certificates.rolePlaceholder}
                  className="field-input bg-[#FFFFFF] text-xs py-1.5"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                  {t.certificates.fieldDate}
                </label>
                <input
                  type="text"
                  value={certDate}
                  onChange={(e) => setCertDate(e.target.value)}
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-xs py-1.5"
                />
              </div>
            </div>
          </div>

          {/* Right Live A4 Landscape Preview Stage */}
          <div className="sheet rounded-xl p-4 sm:p-6 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#767D8A]">
              <span>{t.certificates.previewMeta}</span>
              <span className="font-mono-tabular">{Math.round(scale * 100)}%</span>
            </div>

            <div
              ref={stageRef}
              className="w-full overflow-hidden flex justify-center items-start py-2"
            >
              <div
                style={{
                  width: 1122,
                  height: 794,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top center',
                  marginBottom: Math.round(794 * scale - 794),
                  flexShrink: 0,
                  boxShadow:
                    '0 2px 6px rgba(24,26,31,0.06), 0 18px 44px rgba(19,37,63,0.16)',
                }}
              >
                <CertificateSheet data={activePreviewData} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
