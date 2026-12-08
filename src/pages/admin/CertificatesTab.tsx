import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  CertificateSourceType,
  IssueCertificateInput,
  IssuedCertificate,
  LiveGameAnalytics,
  LiveGameSummary,
  Locale,
  QuizSession,
  SessionStatistics,
} from '../../types/quiz';
import { quizService } from '../../services/quizService';
import {
  buildCertificateVerifyUrl,
  normalizeCertificateSerial,
  readStoredVerifyBaseUrl,
  writeStoredVerifyBaseUrl,
} from '../../lib/certificateVerify';
import { formatDateTime } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
import {
  CertificateSheet,
  type CertificateData,
  type CertificateTemplate,
} from '../../components/CertificateSheet';

type CertSourceMode = 'session' | 'live' | 'manual' | 'registry';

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

  // Official Registry & QR Verification state
  const [registryItems, setRegistryItems] = useState<IssuedCertificate[]>([]);
  const [registryDbReady, setRegistryDbReady] = useState<boolean>(true);
  const [registryBusy, setRegistryBusy] = useState<boolean>(false);
  const [registryNotice, setRegistryNotice] = useState<string | null>(null);
  const [registrySearch, setRegistrySearch] = useState<string>('');
  const [registryFilter, setRegistryFilter] = useState<'all' | 'valid' | 'revoked'>('all');
  const [copiedSerial, setCopiedSerial] = useState<string | null>(null);
  const [verifyBaseUrl, setVerifyBaseUrl] = useState<string>(readStoredVerifyBaseUrl);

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
  }, [sourceMode]);

  const loadRegistry = useCallback(async () => {
    try {
      const res = await quizService.listIssuedCertificates(300);
      setRegistryItems(res.items);
      setRegistryDbReady(res.dbReady);
    } catch {
      // non-blocking
    }
  }, []);

  // Load sessions, Live Arena lists, and issued certificate registry
  const loadSources = useCallback(async () => {
    setLoadingLists(true);
    setError(null);
    try {
      const [sList, lList, regRes] = await Promise.all([
        quizService.listSessions(),
        quizService.listLiveGames(),
        quizService.listIssuedCertificates(300).catch(() => ({
          items: [] as IssuedCertificate[],
          dbReady: false,
        })),
      ]);
      setSessions(sList);
      setLiveGames(lList);
      setRegistryItems(regRes.items);
      setRegistryDbReady(regRes.dbReady);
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
      verifyBaseUrl,
    }),
    [template, certLang, certDate, signatories, verifyBaseUrl]
  );

  const activePreviewData: CertificateData = useMemo(() => {
    if (sourceMode === 'session' || sourceMode === 'live') {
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
      verifyBaseUrl,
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
    verifyBaseUrl,
  ]);

  const toIssueInput = useCallback(
    (item: CertificateData, srcType: CertificateSourceType, srcRef: string | null): IssueCertificateInput => ({
      serial: normalizeCertificateSerial(item.serial),
      template: item.template,
      lang: item.lang,
      place: item.place,
      recipient_name: item.name,
      group_name: item.group,
      subject: item.subject,
      score: item.score,
      grade: item.grade,
      issue_date: item.date,
      sig1_name: item.sig1Name,
      sig1_role: item.sig1Role,
      sig2_name: item.sig2Name,
      sig2_role: item.sig2Role,
      source_type: srcType,
      source_ref: srcRef,
    }),
    []
  );

  const registerCertificatesNow = useCallback(
    async (items: CertificateData[], srcType: CertificateSourceType, srcRef: string | null) => {
      if (items.length === 0) return;
      setRegistryBusy(true);
      try {
        const payload = items.map((item) => toIssueInput(item, srcType, srcRef));
        const res = await quizService.registerIssuedCertificates(payload);
        setRegistryDbReady(res.dbReady);
        await loadRegistry();
        setRegistryNotice(
          t.certificates.registrySavedNotice.replace('{count}', String(res.items.length || items.length))
        );
        window.setTimeout(() => setRegistryNotice(null), 3200);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setRegistryBusy(false);
      }
    },
    [toIssueInput, loadRegistry, t.certificates.registrySavedNotice, errorText]
  );

  const triggerCertificatePrint = async (
    items: CertificateData[],
    options?: { skipRegister?: boolean }
  ) => {
    if (items.length === 0) return;

    if (!options?.skipRegister) {
      const srcType: CertificateSourceType =
        sourceMode === 'session' ? 'session' : sourceMode === 'live' ? 'live' : 'manual';
      const srcRef =
        sourceMode === 'session'
          ? selectedSessionId || null
          : sourceMode === 'live'
            ? selectedLivePin || null
            : null;
      await registerCertificatesNow(items, srcType, srcRef);
    }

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
    }, 140);
  };

  const handlePrintCurrent = () => {
    void triggerCertificatePrint([activePreviewData]);
  };

  const handlePrintSelectedBatch = () => {
    const selected = recipients.filter((r) => checkedIds.has(r.id)).map(toCertData);
    void triggerCertificatePrint(selected);
  };

  const handleRegisterCurrentOnly = () => {
    const srcType: CertificateSourceType =
      sourceMode === 'session' ? 'session' : sourceMode === 'live' ? 'live' : 'manual';
    const srcRef =
      sourceMode === 'session'
        ? selectedSessionId || null
        : sourceMode === 'live'
          ? selectedLivePin || null
          : null;
    void registerCertificatesNow([activePreviewData], srcType, srcRef);
  };

  const handleCopyVerifyUrl = (serial: string) => {
    const url = buildCertificateVerifyUrl(serial, verifyBaseUrl);
    void navigator.clipboard?.writeText(url);
    setCopiedSerial(serial);
    window.setTimeout(() => setCopiedSerial((curr) => (curr === serial ? null : curr)), 1800);
  };

  const handleToggleRevoke = async (item: IssuedCertificate) => {
    setRegistryBusy(true);
    setError(null);
    try {
      if (item.status === 'valid') {
        const reason = window.prompt(t.certificates.registryRevokePrompt, '');
        if (reason === null) {
          setRegistryBusy(false);
          return;
        }
        await quizService.setCertificateStatus(item.id, 'revoked', reason);
      } else {
        await quizService.setCertificateStatus(item.id, 'valid', null);
      }
      await loadRegistry();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRegistryBusy(false);
    }
  };

  const handleDeleteRegistered = async (item: IssuedCertificate) => {
    if (!window.confirm(`${t.app.confirmDelete}\n${item.serial} · ${item.recipient_name}`)) return;
    setRegistryBusy(true);
    setError(null);
    try {
      await quizService.deleteIssuedCertificate(item.id);
      await loadRegistry();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRegistryBusy(false);
    }
  };

  const handleReprintFromRegistry = (item: IssuedCertificate) => {
    const certData: CertificateData = {
      template: item.template,
      lang: item.lang,
      place: item.place,
      name: item.recipient_name,
      group: item.group_name,
      subject: item.subject,
      score: item.score,
      grade: item.grade,
      date: item.issue_date,
      sig1Name: item.sig1_name,
      sig1Role: item.sig1_role,
      sig2Name: item.sig2_name,
      sig2Role: item.sig2_role,
      serial: item.serial,
      verifyBaseUrl,
    };
    void triggerCertificatePrint([certData], { skipRegister: true });
  };

  const activeRegisteredRecord = useMemo(() => {
    const clean = normalizeCertificateSerial(activePreviewData.serial);
    return registryItems.find((c) => c.serial.toUpperCase() === clean) ?? null;
  }, [registryItems, activePreviewData.serial]);

  const activeVerifyUrl = useMemo(
    () => buildCertificateVerifyUrl(activePreviewData.serial, verifyBaseUrl),
    [activePreviewData.serial, verifyBaseUrl]
  );

  const registryValidCount = useMemo(
    () => registryItems.filter((c) => c.status === 'valid').length,
    [registryItems]
  );
  const registryRevokedCount = registryItems.length - registryValidCount;

  const filteredRegistry = useMemo(() => {
    const q = registrySearch.trim().toLowerCase();
    return registryItems.filter((item) => {
      if (registryFilter === 'valid' && item.status !== 'valid') return false;
      if (registryFilter === 'revoked' && item.status !== 'revoked') return false;
      if (!q) return true;
      const hay = [item.serial, item.recipient_name, item.group_name, item.subject]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [registryItems, registryFilter, registrySearch]);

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

          {sourceMode !== 'registry' && (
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
                disabled={registryBusy}
                onClick={handleRegisterCurrentOnly}
                className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
              >
                {registryBusy ? t.app.saving : t.certificates.registerOnlyBtn}
              </button>

              <button
                type="button"
                disabled={registryBusy}
                onClick={handlePrintCurrent}
                className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
              >
                {t.certificates.printSingleBtn}
              </button>

              {(sourceMode === 'session' || sourceMode === 'live') && selectedBatchCount > 0 && (
                <button
                  type="button"
                  disabled={registryBusy}
                  onClick={handlePrintSelectedBatch}
                  className="btn-primary text-xs sm:text-sm py-2 px-4"
                >
                  {t.certificates.printBatchBtn.replace('{count}', String(selectedBatchCount))}
                </button>
              )}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {registryNotice && (
          <div role="status" className="rounded-xl bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-sm font-medium">
            {registryNotice}
          </div>
        )}

        {!registryDbReady && !quizService.isDemo && (
          <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs leading-relaxed">
            {t.certificates.registryDbLocalNote}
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
              else if (next === 'registry') void loadRegistry();
            }}
            options={[
              { value: 'session', label: t.certificates.srcSession },
              { value: 'live', label: t.certificates.srcLive },
              { value: 'manual', label: t.certificates.srcManual },
              {
                value: 'registry',
                label: `${t.certificates.srcRegistry} (${registryItems.length})`,
              },
            ]}
            className="inline-flex gap-1"
            itemClassName="px-3.5 py-2 text-xs sm:text-sm font-semibold"
          />
        </div>

        {sourceMode === 'registry' ? (
          <div className="space-y-4">
            {/* Registry KPI Strip */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
              <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
                <div className="text-[11px] font-medium text-[#767D8A] truncate">
                  {t.certificates.registryStatTotal}
                </div>
                <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#181A1F] mt-0.5">
                  {registryItems.length}
                </div>
              </div>
              <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
                <div className="text-[11px] font-medium text-[#767D8A] truncate">
                  {t.certificates.registryStatValid}
                </div>
                <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#1F6B48] mt-0.5">
                  {registryValidCount}
                </div>
              </div>
              <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
                <div className="text-[11px] font-medium text-[#767D8A] truncate">
                  {t.certificates.registryStatRevoked}
                </div>
                <div
                  className={`font-mono-tabular text-xl sm:text-2xl font-bold mt-0.5 ${
                    registryRevokedCount > 0 ? 'text-[#9E2A2B]' : 'text-[#181A1F]'
                  }`}
                >
                  {registryRevokedCount}
                </div>
              </div>
            </div>

            {/* Registry Filter & Search Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <LiquidSegmentedControl<'all' | 'valid' | 'revoked'>
                value={registryFilter}
                onChange={setRegistryFilter}
                options={[
                  { value: 'all', label: `${t.app.all} (${registryItems.length})` },
                  { value: 'valid', label: `${t.certificates.registryStatValid} (${registryValidCount})` },
                  {
                    value: 'revoked',
                    label: `${t.certificates.registryStatRevoked} (${registryRevokedCount})`,
                  },
                ]}
                className="inline-flex gap-1 self-start"
                itemClassName="px-3 py-1.5 text-xs font-semibold"
              />

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="search"
                  value={registrySearch}
                  onChange={(e) => setRegistrySearch(e.target.value)}
                  placeholder={t.certificates.registrySearchPlaceholder}
                  className="field-input text-xs sm:text-sm py-2 sm:w-64"
                />
                <button
                  type="button"
                  onClick={() => void loadRegistry()}
                  className="btn-secondary text-xs py-2 px-3 shrink-0"
                >
                  {t.adminPro.refreshBtn}
                </button>
              </div>
            </div>

            {filteredRegistry.length === 0 ? (
              <div className="sheet rounded-xl p-10 text-center text-sm text-[#767D8A]">
                {t.certificates.registryEmpty}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRegistry.map((item) => {
                  const isRevoked = item.status === 'revoked';
                  const verifyHref = buildCertificateVerifyUrl(item.serial, verifyBaseUrl);
                  return (
                    <article
                      key={item.id}
                      className="sheet rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-semibold ${
                              isRevoked
                                ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                                : 'bg-[#E5F2EC] text-[#1F6B48]'
                            }`}
                          >
                            {isRevoked
                              ? t.certificates.registryStatRevoked
                              : t.certificates.registryStatValid}
                          </span>
                          <span className="font-mono-tabular font-bold px-2.5 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557]">
                            {item.serial}
                          </span>
                          {item.group_name && (
                            <span className="font-mono-tabular px-2 py-0.5 rounded-md bg-[#EFEDE6] text-[#4E5563]">
                              {item.group_name}
                            </span>
                          )}
                          <span className="font-mono-tabular text-[#767D8A]">
                            {item.issue_date || formatDateTime(item.created_at, locale)}
                          </span>
                        </div>

                        <h3 className="font-academic text-base sm:text-lg font-semibold text-[#181A1F] leading-snug break-words">
                          {item.recipient_name}
                        </h3>

                        <div className="text-xs text-[#4E5563] flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span>{item.subject}</span>
                          {item.score && (
                            <>
                              <span className="text-[#767D8A]">·</span>
                              <span className="font-mono-tabular font-semibold text-[#181A1F]">
                                {item.score}
                              </span>
                            </>
                          )}
                        </div>

                        {isRevoked && item.revoked_reason && (
                          <div className="text-xs text-[#9E2A2B] pt-0.5">
                            {t.certificates.verifyRevokedReason}: {item.revoked_reason}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <a
                          href={verifyHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary text-xs py-1.5 px-3 no-underline"
                        >
                          {t.certificates.registryOpenVerifyBtn}
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyVerifyUrl(item.serial)}
                          className="btn-ghost text-xs py-1.5 px-2.5 text-[#1D3557]"
                        >
                          {copiedSerial === item.serial ? t.app.copied : t.app.copy}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReprintFromRegistry(item)}
                          className="btn-ghost text-xs py-1.5 px-2.5 text-[#4E5563]"
                        >
                          A4 PDF
                        </button>
                        <button
                          type="button"
                          disabled={registryBusy}
                          onClick={() => void handleToggleRevoke(item)}
                          className={`btn-ghost text-xs py-1.5 px-2.5 ${
                            isRevoked ? 'text-[#1F6B48]' : 'text-[#9A6316]'
                          }`}
                        >
                          {isRevoked
                            ? t.certificates.registryReinstateBtn
                            : t.certificates.registryRevokeBtn}
                        </button>
                        <button
                          type="button"
                          disabled={registryBusy}
                          onClick={() => void handleDeleteRegistered(item)}
                          className="btn-ghost text-xs py-1.5 px-2.5 text-[#9E2A2B] hover:bg-[#F8E8E8]"
                        >
                          {t.app.delete}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        /* Studio Main 2-Column Layout */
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

              <div>
                <label className="block text-[11px] font-semibold text-[#4E5563] mb-1">
                  {t.certificates.verifyDomainLabel}
                </label>
                <input
                  type="url"
                  value={verifyBaseUrl}
                  onChange={(e) => {
                    const next = e.target.value;
                    setVerifyBaseUrl(next);
                    if (/^https?:\/\//i.test(next.trim())) {
                      writeStoredVerifyBaseUrl(next);
                    }
                  }}
                  placeholder="https://cspu-finals.vercel.app"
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

            {/* Live QR Verification Link & Registry Status Strip */}
            <div className="surface-subtle rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md shrink-0 ${
                    activeRegisteredRecord
                      ? activeRegisteredRecord.status === 'revoked'
                        ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                        : 'bg-[#E5F2EC] text-[#1F6B48]'
                      : 'bg-[#EFEDE6] text-[#4E5563]'
                  }`}
                >
                  {activeRegisteredRecord
                    ? activeRegisteredRecord.status === 'revoked'
                      ? t.certificates.registryStatRevoked
                      : t.certificates.qrRegisteredBadge
                    : t.certificates.qrUnregisteredBadge}
                </span>
                <span className="font-mono-tabular text-xs text-[#4E5563] truncate">
                  {activeVerifyUrl}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyVerifyUrl(activePreviewData.serial)}
                  className="btn-ghost text-xs py-1 px-2.5 text-[#1D3557]"
                >
                  {copiedSerial === activePreviewData.serial ? t.app.copied : t.app.copy}
                </button>
                <a
                  href={activeVerifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary text-xs py-1 px-3 no-underline"
                >
                  {t.certificates.registryOpenVerifyBtn}
                </a>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>
    </>
  );
};
