import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type { ExplanationMode, QuestionDraft, Quiz } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { optionLetter } from '../../lib/format';
import { filterQuestionsByQuery } from '../../lib/questionSearch';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { BulkImportModal } from '../../components/BulkImportModal';
import { BrandLoader } from '../../components/BrandLoader';
import { QuizPaperPrintView } from '../../components/QuizPaperPrintView';
import { QuestionImage } from '../../components/QuestionImage';
import { QuestionIndexLabel, QuestionWatermark } from '../../components/QuestionWatermark';
import {
  isLikelyImageUrl,
  normalizeImageUrl,
  resolveQuestionMedia,
} from '../../lib/imageUrl';
import {
  auditQuizQuestions,
  exportQuizAsCsv,
  exportQuizAsJson,
  exportQuizAsMarkdown,
  type QuizAuditIssue,
} from '../../lib/quizAuditExport';

const PAGE_SIZE = 25;

interface QuizEditorViewProps {
  quizId: string;
  onBack: () => void;
}

function emptyQuestion(variant: string | null = null): QuestionDraft {
  return {
    variant,
    prompt: '',
    image_url: null,
    options: [
      { id: 'a', text: '' },
      { id: 'b', text: '' },
      { id: 'c', text: '' },
      { id: 'd', text: '' },
    ],
    correct_option_ids: ['a'],
    allow_multiple_override: null,
    time_limit_sec: null,
    explanation: null,
    explanation_attachment_url: null,
    explanation_attachment_name: null,
    points: 1,
  };
}

export const QuizEditorView: React.FC<QuizEditorViewProps> = ({ quizId, onBack }) => {
  const { t, errorText } = useI18n();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [dirtyQuestionIndices, setDirtyQuestionIndices] = useState<Set<number>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [paperMode, setPaperMode] = useState(false);
  const [restoringArchive, setRestoringArchive] = useState(false);

  // Search, Jump, Variant Filter & Pagination state for large question banks (200-1000+ items)
  const [searchQuery, setSearchQuery] = useState('');
  const [variantFilter, setVariantFilter] = useState<string | null>(null);
  const [jumpInput, setJumpInput] = useState('');
  const [page, setPage] = useState<number>(0); // 0-based page, or -1 for Show All
  const [highlightedIdx, setHighlightedIdx] = useState<number | null>(null);
  const [multiKeyToggleSet, setMultiKeyToggleSet] = useState<Set<number>>(() => new Set());
  const pendingScrollIdxRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const variantStats = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;
    for (const q of questions) {
      const v = q.variant?.trim();
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
      else unassigned++;
    }
    return {
      entries: Array.from(counts.entries()),
      names: Array.from(counts.keys()),
      unassigned,
    };
  }, [questions]);

  const auditReport = useMemo(() => auditQuizQuestions(questions), [questions]);
  const auditIssueCount = auditReport.errors.length + auditReport.warnings.length;

  const formatAuditIssue = (issue: QuizAuditIssue): string => {
    switch (issue.kind) {
      case 'empty_prompt':
        return t.adminPro.auditEmptyPrompt;
      case 'few_options':
        return t.adminPro.auditFewOptions;
      case 'empty_option':
        return t.adminPro.auditEmptyOption;
      case 'no_correct':
        return t.adminPro.auditNoCorrect;
      case 'duplicate_prompt':
        return t.adminPro.auditDuplicatePrompt.replace(
          '{other}',
          String(issue.otherQuestionNumber ?? '?')
        );
      case 'duplicate_option':
        return t.adminPro.auditDuplicateOption;
    }
  };

  const isSearching = searchQuery.trim().length > 0;

  const { matches: filteredMatches, exactNumber } = useMemo(
    () => filterQuestionsByQuery(questions, searchQuery, variantFilter),
    [questions, searchQuery, variantFilter]
  );

  const totalPages = Math.max(1, Math.ceil(filteredMatches.length / PAGE_SIZE));
  const safePage = page === -1 ? -1 : Math.min(page, totalPages - 1);

  const visibleItems = useMemo(() => {
    if (isSearching) return filteredMatches;
    if (safePage === -1 || filteredMatches.length <= PAGE_SIZE) return filteredMatches;
    const start = safePage * PAGE_SIZE;
    return filteredMatches.slice(start, start + PAGE_SIZE);
  }, [filteredMatches, isSearching, safePage]);

  const jumpToQuestionNumber = useCallback(
    (rawNum: number, clearFilter = true) => {
      if (questions.length === 0 || !Number.isFinite(rawNum)) return;
      const targetIdx = Math.max(0, Math.min(questions.length - 1, Math.round(rawNum) - 1));
      if (clearFilter) {
        setSearchQuery('');
        setVariantFilter(null);
      }
      if (page !== -1 && questions.length > PAGE_SIZE) {
        setPage(Math.floor(targetIdx / PAGE_SIZE));
      }
      pendingScrollIdxRef.current = targetIdx;
      setHighlightedIdx(targetIdx);
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedIdx((curr) => (curr === targetIdx ? null : curr));
      }, 2400);
    },
    [questions.length, page]
  );

  useEffect(() => {
    const targetIdx = pendingScrollIdxRef.current;
    if (targetIdx === null) return;
    pendingScrollIdxRef.current = null;
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`editor-question-${targetIdx}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }, [visibleItems, safePage, searchQuery, variantFilter, questions.length]);

  const handleAddQuestion = () => {
    const defaultVar = variantFilter && variantFilter !== '__none__' ? variantFilter : null;
    const nextNum = questions.length + 1;
    setQuestions((prev) => [...prev, emptyQuestion(defaultVar)]);
    setHasUnsavedChanges(true);
    setSavedNotice(false);
    setDirtyQuestionIndices((prev) => new Set(prev).add(nextNum - 1));
    setSearchQuery('');
    if (!defaultVar) {
      setVariantFilter(null);
      if (page !== -1 && nextNum > PAGE_SIZE) {
        setPage(Math.floor((nextNum - 1) / PAGE_SIZE));
      }
    }
    pendingScrollIdxRef.current = nextNum - 1;
    setHighlightedIdx(nextNum - 1);
  };

  const formatMatchBadge = (field: string): string => {
    if (field === 'number') return t.admin.matchFieldNumber;
    if (field === 'variant') return t.admin.variantLabel;
    if (field === 'prompt') return t.admin.matchFieldPrompt;
    if (field === 'explanation') return t.admin.matchFieldExplanation;
    if (field.startsWith('option:')) {
      return t.admin.matchFieldOption.replace('{letter}', field.slice(7));
    }
    return field;
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await quizService.getQuizWithQuestions(quizId);
      setQuiz(data.quiz);
      setQuestions(
        data.questions.map((q) => ({
          id: q.id,
          variant: q.variant ?? null,
          prompt: q.prompt,
          image_url: q.image_url,
          options: q.options,
          correct_option_ids: q.correct_option_ids,
          allow_multiple_override: q.allow_multiple_override,
          time_limit_sec: q.time_limit_sec,
          explanation: q.explanation,
          explanation_attachment_url: q.explanation_attachment_url,
          explanation_attachment_name: q.explanation_attachment_name,
          points: q.points,
        }))
      );
      setHasUnsavedChanges(false);
      setDirtyQuestionIndices(new Set());
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [quizId, errorText]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateQuizField = <K extends keyof Quiz>(key: K, value: Quiz[K]) => {
    setQuiz((prev) => (prev ? { ...prev, [key]: value } : prev));
    setHasUnsavedChanges(true);
    setSavedNotice(false);
  };

  const updateQuestion = (index: number, updater: (q: QuestionDraft) => QuestionDraft) => {
    setQuestions((prev) => prev.map((item, idx) => (idx === index ? updater(item) : item)));
    setHasUnsavedChanges(true);
    setDirtyQuestionIndices((prev) => {
      if (prev.has(index)) return prev;
      const next = new Set(prev);
      next.add(index);
      return next;
    });
    setSavedNotice(false);
  };

  const moveQuestion = (index: number, delta: -1 | 1) => {
    setQuestions((prev) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
      return copy;
    });
    setHasUnsavedChanges(true);
    setSavedNotice(false);
  };

  const handleUploadFile = async (
    qIndex: number,
    target: 'question_image' | 'explanation_attachment',
    file: File
  ) => {
    try {
      const uploaded = await quizService.uploadQuizAsset(file);
      updateQuestion(qIndex, (q) =>
        target === 'question_image'
          ? { ...q, image_url: uploaded.url }
          : {
              ...q,
              explanation_attachment_url: uploaded.url,
              explanation_attachment_name: uploaded.name,
            }
      );
    } catch (err) {
      setError(errorText(err));
    }
  };

  const handleSaveAll = async () => {
    if (!quiz) return;
    setError(null);

    // Validate questions before saving
    const cleaned: QuestionDraft[] = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.prompt.trim()) {
        setError(`${t.room.questionOf} ${i + 1}: ${t.admin.questionPrompt} required.`);
        jumpToQuestionNumber(i + 1);
        return;
      }
      const nonEmptyOptions = q.options.filter((o) => o.text.trim().length > 0);
      if (nonEmptyOptions.length < 2) {
        setError(`${t.room.questionOf} ${i + 1}: at least 2 options required.`);
        jumpToQuestionNumber(i + 1);
        return;
      }
      const validIds = new Set(nonEmptyOptions.map((o) => o.id));
      const validCorrect = q.correct_option_ids.filter((id) => validIds.has(id));
      if (validCorrect.length === 0) {
        setError(`${t.room.questionOf} ${i + 1}: mark at least one correct option.`);
        jumpToQuestionNumber(i + 1);
        return;
      }
      cleaned.push({
        ...q,
        options: nonEmptyOptions,
        correct_option_ids: validCorrect,
      });
    }

    setSaving(true);
    try {
      const updatedQuiz = await quizService.updateQuiz(quiz.id, quiz);
      const savedQuestions = await quizService.saveQuizQuestions(quiz.id, cleaned);
      setQuiz(updatedQuiz);
      setQuestions(
        savedQuestions.map((q) => ({
          id: q.id,
          variant: q.variant ?? null,
          prompt: q.prompt,
          image_url: q.image_url,
          options: q.options,
          correct_option_ids: q.correct_option_ids,
          allow_multiple_override: q.allow_multiple_override,
          time_limit_sec: q.time_limit_sec,
          explanation: q.explanation,
          explanation_attachment_url: q.explanation_attachment_url,
          explanation_attachment_name: q.explanation_attachment_name,
          points: q.points,
        }))
      );
      setHasUnsavedChanges(false);
      setDirtyQuestionIndices(new Set());
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAllRef = useRef(handleSaveAll);
  handleSaveAllRef.current = handleSaveAll;

  // Global Ctrl+S / Cmd+S shortcut to save directly from any question without scrolling
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving && !paperMode) {
          void handleSaveAllRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saving, paperMode]);

  // Warn before accidentally leaving tab with unsaved edits
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  if (loading || !quiz) {
    return (
      <div className="sheet rounded-lg p-12">
        <BrandLoader size="md" />
      </div>
    );
  }

  if (paperMode) {
    return (
      <QuizPaperPrintView
        quiz={quiz}
        questions={questions}
        variantNames={variantStats.names}
        onClose={() => setPaperMode(false)}
      />
    );
  }

  return (
    <div className="space-y-6 pb-24">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button type="button" onClick={onBack} className="btn-ghost text-xs px-0 mb-1">
            {t.app.back} · {t.admin.navQuizzes}
          </button>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {quiz.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {savedNotice && (
            <span className="text-xs font-medium px-3 py-1.5 rounded bg-[#E5F2EC] text-[#1F6B48]">
              {t.admin.savedSuccess}
            </span>
          )}

          <button
            type="button"
            onClick={() => setAuditOpen((v) => !v)}
            className={`btn-secondary text-xs sm:text-sm py-2 px-3 ${
              auditOpen ? 'bg-[#E7EEF6] text-[#1D3557]' : ''
            }`}
          >
            <span>{t.adminPro.auditBtn}</span>
            <span
              className={`font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                auditReport.errors.length > 0
                  ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                  : auditReport.warnings.length > 0
                    ? 'bg-[#F7EFE1] text-[#9A6316]'
                    : 'bg-[#E5F2EC] text-[#1F6B48]'
              }`}
            >
              {auditIssueCount === 0 ? `${auditReport.score}%` : auditIssueCount}
            </span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="btn-secondary text-xs sm:text-sm py-2 px-3"
            >
              {t.adminPro.exportBtn}
            </button>
            {exportMenuOpen && (
              <div className="sheet-elevated absolute right-0 mt-2 w-60 rounded-xl p-1.5 z-30 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    exportQuizAsJson(quiz, questions);
                    setExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-[#181A1F] hover:bg-[#EFEDE6] cursor-pointer"
                >
                  {t.adminPro.exportJson}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportQuizAsCsv(quiz, questions);
                    setExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-[#181A1F] hover:bg-[#EFEDE6] cursor-pointer"
                >
                  {t.adminPro.exportCsv}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportQuizAsMarkdown(quiz, questions);
                    setExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-[#181A1F] hover:bg-[#EFEDE6] cursor-pointer"
                >
                  {t.adminPro.exportMd}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPaperMode(true)}
            className="btn-secondary text-xs sm:text-sm py-2 px-3"
          >
            {t.adminPro.paperBtn}
          </button>

          <button type="button" onClick={() => setBulkOpen(true)} className="btn-secondary text-xs sm:text-sm py-2 px-3">
            {t.admin.bulkImport}
          </button>
          <button type="button" disabled={saving} onClick={handleSaveAll} className="btn-primary text-xs sm:text-sm py-2 px-4">
            {saving ? t.app.saving : t.admin.saveQuiz}
          </button>
        </div>
      </div>

      {/* Collapsible Question Bank Quality Audit Panel */}
      {auditOpen && (
        <section className="sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-academic text-lg sm:text-xl font-semibold text-[#181A1F]">
                {t.adminPro.auditTitle}
              </h2>
              <p className="text-xs text-[#4E5563] mt-0.5">
                {t.adminPro.auditSummaryErrors
                  .replace('{errors}', String(auditReport.errors.length))
                  .replace('{warnings}', String(auditReport.warnings.length))}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wider text-[#767D8A] font-semibold">
                  {t.adminPro.auditScoreLabel}
                </div>
                <div
                  className={`font-mono-tabular text-2xl font-bold ${
                    auditReport.score >= 85
                      ? 'text-[#1F6B48]'
                      : auditReport.score >= 60
                        ? 'text-[#9A6316]'
                        : 'text-[#9E2A2B]'
                  }`}
                >
                  {auditReport.score}%
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuditOpen(false)}
                className="btn-ghost text-xs py-1.5 px-2.5"
              >
                {t.app.close}
              </button>
            </div>
          </div>

          {auditIssueCount === 0 ? (
            <div className="rounded-xl bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-sm font-medium">
              {t.adminPro.auditClean}
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {[...auditReport.errors, ...auditReport.warnings].map((issue, i) => (
                <div
                  key={`${issue.questionNumber}-${issue.kind}-${i}`}
                  className={`rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm ${
                    issue.severity === 'error'
                      ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                      : 'bg-[#F7EFE1] text-[#9A6316]'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono-tabular font-bold mr-2">
                      #{issue.questionNumber}
                    </span>
                    <span>{formatAuditIssue(issue)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      jumpToQuestionNumber(issue.questionNumber);
                      setAuditOpen(false);
                    }}
                    className="px-2.5 py-1 rounded-md bg-[#FFFFFF] text-[#181A1F] text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {t.adminPro.auditJumpBtn}
                  </button>
                </div>
              ))}
            </div>
          )}

          {auditReport.missingExplanationCount > 0 && (
            <div className="text-xs text-[#767D8A]">
              {t.adminPro.auditNoExplainNote.replace(
                '{count}',
                String(auditReport.missingExplanationCount)
              )}
            </div>
          )}
        </section>
      )}

      {error && (
        <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {quiz.is_archived && (
        <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs sm:text-sm">
            <div className="font-semibold">{t.admin.quizArchivedEditorBanner}</div>
            {quiz.archive_note && <div className="opacity-90">{quiz.archive_note}</div>}
          </div>
          <button
            type="button"
            disabled={restoringArchive}
            onClick={async () => {
              setRestoringArchive(true);
              setError(null);
              try {
                await quizService.restoreQuiz(quiz.id);
                setQuiz((prev) =>
                  prev ? { ...prev, is_archived: false, archived_at: null } : prev
                );
              } catch (err) {
                setError(errorText(err));
              } finally {
                setRestoringArchive(false);
              }
            }}
            className="px-3.5 py-2 rounded-lg bg-[#FFFFFF] text-[#1F6B48] text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
          >
            {restoringArchive ? t.app.loading : t.admin.quizRestoreBtn}
          </button>
        </div>
      )}

      {/* Quiz Metadata & Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Basic Info + Timer Rules */}
        <div className="lg:col-span-5 sheet rounded-lg p-6 space-y-5">
          <h2 className="font-academic text-lg font-semibold text-[#181A1F]">
            {t.admin.quizSettings}
          </h2>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.quizTitle}
            </label>
            <input
              type="text"
              value={quiz.title}
              onChange={(e) => updateQuizField('title', e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.quizSubject}
            </label>
            <input
              type="text"
              value={quiz.subject}
              onChange={(e) => updateQuizField('subject', e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.quizDescription}
            </label>
            <textarea
              rows={2}
              value={quiz.description}
              onChange={(e) => updateQuizField('description', e.target.value)}
              className="field-input resize-y"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.settingDefaultTimer}
              </label>
              <input
                type="number"
                min={5}
                max={600}
                value={quiz.default_time_limit_sec}
                onChange={(e) =>
                  updateQuizField('default_time_limit_sec', Math.max(5, Number(e.target.value)))
                }
                className="field-input font-mono-tabular"
              />
              <div className="flex flex-wrap gap-1 mt-2">
                {[15, 30, 45, 60, 90].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateQuizField('default_time_limit_sec', sec)}
                    className={`px-2 py-0.5 rounded text-xs font-mono-tabular cursor-pointer ${
                      quiz.default_time_limit_sec === sec
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#4E5563]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.settingRevealDelay}
              </label>
              <input
                type="number"
                min={2}
                max={120}
                value={quiz.reveal_delay_sec}
                onChange={(e) =>
                  updateQuizField('reveal_delay_sec', Math.max(2, Number(e.target.value)))
                }
                className="field-input font-mono-tabular"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2">
              {t.admin.settingExplanationMode}
            </div>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'always', label: t.admin.expAlways },
                  { id: 'on_wrong', label: t.admin.expOnWrong },
                  { id: 'after_close', label: t.admin.expAfterClose },
                ] as Array<{ id: ExplanationMode; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => updateQuizField('show_explanation_mode', item.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-md text-sm cursor-pointer transition-colors ${
                    quiz.show_explanation_mode === item.id
                      ? 'bg-[#E7EEF6] text-[#1D3557] font-medium'
                      : 'bg-[#F6F5F0] text-[#4E5563] hover:bg-[#EFEDE6]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Poll / Quiz Behavior Switches */}
        <div className="lg:col-span-7 sheet rounded-lg p-6 space-y-1">
          <ToggleSwitch
            checked={Boolean(quiz.is_public)}
            onChange={(v) => updateQuizField('is_public', v)}
            label={t.admin.settingIsPublic}
            description={t.admin.settingIsPublicDesc}
          />
          <ToggleSwitch
            checked={quiz.show_who_voted}
            onChange={(v) => updateQuizField('show_who_voted', v)}
            label={t.admin.settingShowWhoVoted}
            description={t.admin.settingShowWhoVotedDesc}
          />
          <ToggleSwitch
            checked={quiz.allow_multiple_answers}
            onChange={(v) => updateQuizField('allow_multiple_answers', v)}
            label={t.admin.settingMultiple}
            description={t.admin.settingMultipleDesc}
          />
          <ToggleSwitch
            checked={quiz.allow_revoting}
            onChange={(v) => updateQuizField('allow_revoting', v)}
            label={t.admin.settingRevoting}
            description={t.admin.settingRevotingDesc}
          />
          <ToggleSwitch
            checked={quiz.shuffle_options}
            onChange={(v) => updateQuizField('shuffle_options', v)}
            label={t.admin.settingShuffleOptions}
            description={t.admin.settingShuffleOptionsDesc}
          />
          <ToggleSwitch
            checked={quiz.shuffle_questions}
            onChange={(v) => updateQuizField('shuffle_questions', v)}
            label={t.admin.settingShuffleQuestions}
            description={t.admin.settingShuffleQuestionsDesc}
          />
          <ToggleSwitch
            checked={quiz.auto_advance_when_all_voted}
            onChange={(v) => updateQuizField('auto_advance_when_all_voted', v)}
            label={t.admin.settingAutoAdvance}
            description={t.admin.settingAutoAdvanceDesc}
          />
        </div>
      </div>

      {/* Questions List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
            {t.admin.questionsHeading} ({questions.length})
          </h2>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setBulkOpen(true)} className="btn-secondary text-sm">
              {t.admin.bulkImport}
            </button>
            <button
              type="button"
              onClick={handleAddQuestion}
              className="btn-primary text-sm"
            >
              {t.admin.addQuestion}
            </button>
          </div>
        </div>

        {/* Sticky Global Question Search & Number Jump Bar */}
        {questions.length > 0 && (
          <div className="sticky top-3 z-20 sheet rounded-lg p-4 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex-1 flex items-center gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      exactNumber !== null &&
                      exactNumber >= 1 &&
                      exactNumber <= questions.length
                    ) {
                      e.preventDefault();
                      jumpToQuestionNumber(exactNumber, true);
                    }
                  }}
                  placeholder={t.admin.searchQuestionsPlaceholder}
                  className="field-input py-2.5 text-sm"
                />
                {isSearching && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="btn-secondary text-xs py-2.5 px-3 shrink-0"
                  >
                    {t.admin.clearSearch}
                  </button>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = Number(jumpInput.replace(/[^0-9]/g, ''));
                  if (num >= 1 && num <= questions.length) {
                    jumpToQuestionNumber(num, true);
                    setJumpInput('');
                  }
                }}
                className="flex items-center gap-2 shrink-0"
              >
                <input
                  type="number"
                  min={1}
                  max={questions.length}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder={t.admin.jumpNumberPlaceholder.replace(
                    '{max}',
                    String(questions.length)
                  )}
                  className="field-input font-mono-tabular py-2.5 text-sm w-36"
                />
                <button
                  type="submit"
                  disabled={
                    !jumpInput.trim() ||
                    Number(jumpInput) < 1 ||
                    Number(jumpInput) > questions.length
                  }
                  className="btn-secondary text-sm py-2.5 px-4 shrink-0"
                >
                  {t.admin.jumpToQuestion}
                </button>
              </form>
            </div>

            {/* Variant Filter Bar (shown automatically when quiz has variants) */}
            {variantStats.entries.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setVariantFilter(null);
                    setPage(0);
                  }}
                  className={`px-3 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                    variantFilter === null
                      ? 'bg-[#1D3557] text-[#FFFFFF]'
                      : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9]'
                  }`}
                >
                  {t.app.all} ({questions.length})
                </button>
                {variantStats.entries.map(([vName, vCnt]) => (
                  <button
                    key={vName}
                    type="button"
                    onClick={() => {
                      setVariantFilter(vName);
                      setPage(0);
                    }}
                    className={`px-3 py-1 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                      variantFilter === vName
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9]'
                    }`}
                  >
                    {t.admin.variantLabel} {vName} ({vCnt})
                  </button>
                ))}
                {variantStats.unassigned > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setVariantFilter('__none__');
                      setPage(0);
                    }}
                    className={`px-3 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                      variantFilter === '__none__'
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9]'
                    }`}
                  >
                    {t.admin.unassignedVariant} ({variantStats.unassigned})
                  </button>
                )}
              </div>
            )}

            {/* Search Status OR Compact Range Selector */}
            {isSearching ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono-tabular font-medium text-[#4E5563]">
                  {t.admin.searchFoundCount
                    .replace('{found}', String(filteredMatches.length))
                    .replace('{total}', String(questions.length))}
                </span>
                {exactNumber !== null &&
                  exactNumber >= 1 &&
                  exactNumber <= questions.length && (
                    <button
                      type="button"
                      onClick={() => jumpToQuestionNumber(exactNumber, true)}
                      className="px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557] font-medium cursor-pointer hover:bg-[#D5E2F0]"
                    >
                      {t.admin.jumpToExact.replace('{num}', String(exactNumber))}
                    </button>
                  )}
              </div>
            ) : (
              filteredMatches.length > PAGE_SIZE && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {Array.from({ length: totalPages }, (_, pIdx) => {
                    const start = pIdx * PAGE_SIZE + 1;
                    const end = Math.min(filteredMatches.length, (pIdx + 1) * PAGE_SIZE);
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => setPage(pIdx)}
                        className={`px-2.5 py-1 rounded text-xs font-mono-tabular font-medium cursor-pointer transition-colors ${
                          safePage === pIdx
                            ? 'bg-[#1D3557] text-[#FFFFFF]'
                            : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9]'
                        }`}
                      >
                        {start}–{end}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setPage(-1)}
                    className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                      safePage === -1
                        ? 'bg-[#1D3557] text-[#FFFFFF]'
                        : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9]'
                    }`}
                  >
                    {t.admin.showAllQuestions} ({filteredMatches.length})
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {questions.length === 0 ? (
          <div className="sheet rounded-lg p-10 text-center space-y-4">
            <p className="text-sm text-[#4E5563]">{t.app.noData}</p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={handleAddQuestion}
                className="btn-primary text-sm"
              >
                {t.admin.addQuestion}
              </button>
              <button type="button" onClick={() => setBulkOpen(true)} className="btn-secondary text-sm">
                {t.admin.bulkImport}
              </button>
            </div>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="sheet rounded-lg p-10 text-center space-y-3">
            <p className="text-sm text-[#4E5563]">{t.admin.noSearchMatches}</p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="btn-secondary text-sm"
            >
              {t.admin.clearSearch}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleItems.map(({ question: q, originalIndex: qIdx, variantIndex, matchedFields }) => {
              const effectiveMultiple = q.allow_multiple_override ?? quiz.allow_multiple_answers;
              const allowMultiMark =
                effectiveMultiple ||
                q.correct_option_ids.length > 1 ||
                multiKeyToggleSet.has(qIdx);
              const isHighlighted = highlightedIdx === qIdx;

              return (
                <div
                  key={q.id ?? `draft-${qIdx}`}
                  id={`editor-question-${qIdx}`}
                  className={`relative sheet rounded-xl p-6 space-y-5 overflow-hidden transition-colors ${
                    isHighlighted ? 'bg-[#F3F7FC]' : ''
                  }`}
                >
                  <QuestionWatermark number={qIdx + 1} size="md" />
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <QuestionIndexLabel label={t.room.questionOf} number={qIdx + 1} />
                      {q.variant && (
                        <span className="font-mono-tabular text-xs font-medium px-2.5 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F]">
                          {t.admin.variantLabel} {q.variant}
                          {variantIndex ? ` · #${variantIndex}` : ''}
                        </span>
                      )}
                      {isSearching &&
                        matchedFields.map((field) => (
                          <span
                            key={field}
                            className="text-xs px-2 py-0.5 rounded bg-[#F7EFE1] text-[#9A6316] font-medium"
                          >
                            {formatMatchBadge(field)}
                          </span>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dirtyQuestionIndices.has(qIdx) && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveAll()}
                          className="btn-primary text-xs py-1 px-3"
                        >
                          {saving ? t.app.saving : t.app.save}
                        </button>
                      )}
                      <input
                        type="text"
                        value={q.variant ?? ''}
                        onChange={(e) =>
                          updateQuestion(qIdx, (item) => ({
                            ...item,
                            variant: e.target.value || null,
                          }))
                        }
                        placeholder={t.admin.variantLabel}
                        className="field-input py-1 px-2.5 text-xs font-mono-tabular w-24"
                      />
                      <button
                        type="button"
                        disabled={qIdx === 0}
                        onClick={() => moveQuestion(qIdx, -1)}
                        className="btn-ghost text-xs py-1 px-2"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        disabled={qIdx === questions.length - 1}
                        onClick={() => moveQuestion(qIdx, 1)}
                        className="btn-ghost text-xs py-1 px-2"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuestions((prev) => prev.filter((_, idx) => idx !== qIdx));
                          setHasUnsavedChanges(true);
                          setSavedNotice(false);
                        }}
                        className="btn-ghost text-xs py-1 px-2 text-[#9E2A2B] hover:bg-[#F8E8E8]"
                      >
                        {t.app.delete}
                      </button>
                    </div>
                  </div>

                  {/* Prompt */}
                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                      {t.admin.questionPrompt}
                    </label>
                    <textarea
                      rows={2}
                      value={q.prompt}
                      onPaste={(e) => {
                        if (q.image_url) return;
                        const clip = e.clipboardData.getData('text').trim();
                        if (clip && !clip.includes('\n') && isLikelyImageUrl(clip)) {
                          const normalized = normalizeImageUrl(clip);
                          if (normalized) {
                            e.preventDefault();
                            updateQuestion(qIdx, (item) => ({ ...item, image_url: normalized }));
                          }
                        }
                      }}
                      onChange={(e) =>
                        updateQuestion(qIdx, (item) => ({ ...item, prompt: e.target.value }))
                      }
                      className="field-input resize-y"
                    />
                  </div>

                  {/* Question Image + Automatic Live Preview */}
                  {(() => {
                    const media = resolveQuestionMedia(q.prompt, q.image_url);
                    return (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <input
                            type="url"
                            value={q.image_url ?? ''}
                            onChange={(e) => {
                              const rawVal = e.target.value;
                              const trimmed = rawVal.trim();
                              const normalized =
                                trimmed &&
                                (/^!\[[^\]]*\]\(/.test(trimmed) ||
                                  /drive\.google\.com|dropbox\.com|github\.com\/.+\/blob\//i.test(
                                    trimmed
                                  ))
                                  ? normalizeImageUrl(trimmed) ?? trimmed
                                  : trimmed;
                              updateQuestion(qIdx, (item) => ({
                                ...item,
                                image_url: normalized || null,
                              }));
                            }}
                            onBlur={() => {
                              if (!q.image_url) return;
                              const normalized = normalizeImageUrl(q.image_url);
                              if (normalized && normalized !== q.image_url) {
                                updateQuestion(qIdx, (item) => ({
                                  ...item,
                                  image_url: normalized,
                                }));
                              }
                            }}
                            placeholder={t.admin.questionImage}
                            className="field-input flex-1 text-xs py-2"
                          />
                          <label className="btn-secondary text-xs py-2 px-3 cursor-pointer">
                            {t.admin.uploadFile}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleUploadFile(qIdx, 'question_image', file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>

                        {media.extractedFromPrompt && media.imageUrl && (
                          <div className="rounded-md bg-[#E7EEF6] text-[#1D3557] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                            <span>{t.admin.imgPromptDetectedHint}</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(qIdx, (item) => ({
                                  ...item,
                                  prompt: media.promptText,
                                  image_url: media.imageUrl,
                                }))
                              }
                              className="font-semibold underline cursor-pointer bg-transparent p-0 text-[#1D3557]"
                            >
                              {t.admin.imgMoveToFieldBtn}
                            </button>
                          </div>
                        )}

                        {media.imageUrl && (
                          <QuestionImage
                            url={media.imageUrl}
                            maxHeightClass="max-h-56"
                            showErrorState
                            zoomable
                            onRemove={
                              q.image_url
                                ? () =>
                                    updateQuestion(qIdx, (item) => ({
                                      ...item,
                                      image_url: null,
                                    }))
                                : undefined
                            }
                          />
                        )}
                      </div>
                    );
                  })()}

                  {/* Options */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                        {t.admin.optionsLabel}
                      </span>
                      <div className="flex items-center gap-2">
                        {!effectiveMultiple && (
                          <button
                            type="button"
                            onClick={() =>
                              setMultiKeyToggleSet((prev) => {
                                const next = new Set(prev);
                                if (next.has(qIdx)) next.delete(qIdx);
                                else next.add(qIdx);
                                return next;
                              })
                            }
                            className={`text-xs px-2.5 py-1 rounded cursor-pointer transition-colors ${
                              allowMultiMark
                                ? 'bg-[#E7EEF6] text-[#1D3557] font-medium'
                                : 'bg-[#F6F5F0] text-[#4E5563] hover:bg-[#EFEDE6]'
                            }`}
                          >
                            {t.admin.allowAltCorrectToggle}
                          </button>
                        )}
                        {q.options.length < 10 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(qIdx, (item) => {
                                const nextChar = String.fromCharCode(97 + item.options.length);
                                const newId = item.options.some((o) => o.id === nextChar)
                                  ? `opt_${Date.now()}`
                                  : nextChar;
                                return {
                                  ...item,
                                  options: [...item.options, { id: newId, text: '' }],
                                };
                              })
                            }
                            className="btn-ghost text-xs py-1 px-2"
                          >
                            {t.admin.addOption}
                          </button>
                        )}
                      </div>
                    </div>

                    {!effectiveMultiple && q.correct_option_ids.length > 1 && (
                      <div className="rounded-md bg-[#E5F2EC] text-[#1F6B48] px-3 py-2 text-xs font-medium">
                        {t.admin.altCorrectBadge.replace(
                          '{count}',
                          String(q.correct_option_ids.length)
                        )}
                      </div>
                    )}

                    {q.options.map((opt, oIdx) => {
                      const isCorrect = q.correct_option_ids.includes(opt.id);
                      return (
                        <div key={opt.id} className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(qIdx, (item) => {
                                if (allowMultiMark) {
                                  const exists = item.correct_option_ids.includes(opt.id);
                                  const nextIds = exists
                                    ? item.correct_option_ids.filter((id) => id !== opt.id)
                                    : [...item.correct_option_ids, opt.id];
                                  return {
                                    ...item,
                                    correct_option_ids: nextIds.length > 0 ? nextIds : [opt.id],
                                  };
                                }
                                return { ...item, correct_option_ids: [opt.id] };
                              })
                            }
                            className={`px-3 py-2.5 rounded-md text-xs font-mono-tabular font-semibold shrink-0 cursor-pointer transition-colors ${
                              isCorrect
                                ? 'bg-[#1F6B48] text-[#FFFFFF]'
                                : 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9]'
                            }`}
                          >
                            {optionLetter(oIdx)}
                          </button>

                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) =>
                              updateQuestion(qIdx, (item) => ({
                                ...item,
                                options: item.options.map((o) =>
                                  o.id === opt.id ? { ...o, text: e.target.value } : o
                                ),
                              }))
                            }
                            className="field-input py-2.5 text-sm"
                          />

                          {q.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(qIdx, (item) => {
                                  const nextOpts = item.options.filter((o) => o.id !== opt.id);
                                  const nextCorrect = item.correct_option_ids.filter(
                                    (id) => id !== opt.id
                                  );
                                  return {
                                    ...item,
                                    options: nextOpts,
                                    correct_option_ids:
                                      nextCorrect.length > 0 ? nextCorrect : [nextOpts[0].id],
                                  };
                                })
                              }
                              className="btn-ghost text-xs py-2 px-2 text-[#767D8A] hover:text-[#9E2A2B]"
                            >
                              {t.admin.removeOption}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Per-Question Timer, Points, Multi Override */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <div>
                      <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                        {t.admin.questionTimerOverride}
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={600}
                        placeholder={String(quiz.default_time_limit_sec)}
                        value={q.time_limit_sec ?? ''}
                        onChange={(e) =>
                          updateQuestion(qIdx, (item) => ({
                            ...item,
                            time_limit_sec: e.target.value ? Number(e.target.value) : null,
                          }))
                        }
                        className="field-input font-mono-tabular py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                        {t.admin.questionPoints}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={q.points}
                        onChange={(e) =>
                          updateQuestion(qIdx, (item) => ({
                            ...item,
                            points: Math.max(1, Number(e.target.value)),
                          }))
                        }
                        className="field-input font-mono-tabular py-2 text-sm"
                      />
                    </div>

                    <div>
                      <div className="text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                        {t.admin.questionMultipleOverride}
                      </div>
                      <div className="inline-flex bg-[#EFEDE6] p-1 rounded-md gap-1 w-full">
                        {(
                          [
                            { val: null, label: t.admin.inheritDefault },
                            { val: true, label: t.admin.yes },
                            { val: false, label: t.admin.no },
                          ] as Array<{ val: boolean | null; label: string }>
                        ).map((choice) => (
                          <button
                            key={String(choice.val)}
                            type="button"
                            onClick={() =>
                              updateQuestion(qIdx, (item) => ({
                                ...item,
                                allow_multiple_override: choice.val,
                              }))
                            }
                            className={`flex-1 py-1.5 px-2 rounded text-xs font-medium cursor-pointer ${
                              q.allow_multiple_override === choice.val
                                ? 'bg-[#FFFFFF] text-[#181A1F]'
                                : 'bg-transparent text-[#4E5563]'
                            }`}
                          >
                            {choice.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Explanation + Attachment */}
                  <div className="surface-inset rounded-md p-4 space-y-3">
                    <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563]">
                      {t.admin.explanationLabel}
                    </label>
                    <textarea
                      rows={2}
                      value={q.explanation ?? ''}
                      onChange={(e) =>
                        updateQuestion(qIdx, (item) => ({
                          ...item,
                          explanation: e.target.value || null,
                        }))
                      }
                      placeholder={t.admin.explanationPlaceholder}
                      className="field-input bg-[#FFFFFF] text-sm resize-y"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="url"
                        value={q.explanation_attachment_url ?? ''}
                        onChange={(e) =>
                          updateQuestion(qIdx, (item) => ({
                            ...item,
                            explanation_attachment_url: e.target.value.trim() || null,
                          }))
                        }
                        placeholder={t.admin.explanationAttachment}
                        className="field-input bg-[#FFFFFF] flex-1 text-xs py-2"
                      />
                      <label className="btn-secondary text-xs py-2 px-3 cursor-pointer bg-[#FFFFFF]">
                        {t.admin.uploadFile}
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleUploadFile(qIdx, 'explanation_attachment', file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {q.explanation_attachment_url && isLikelyImageUrl(q.explanation_attachment_url) && (
                      <QuestionImage
                        url={q.explanation_attachment_url}
                        maxHeightClass="max-h-44"
                        containerClassName="rounded-md bg-[#FFFFFF] p-2.5"
                        showErrorState
                        zoomable
                        onRemove={() =>
                          updateQuestion(qIdx, (item) => ({
                            ...item,
                            explanation_attachment_url: null,
                            explanation_attachment_name: null,
                          }))
                        }
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {questions.length > 0 && (
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleAddQuestion}
              className="btn-secondary"
            >
              {t.admin.addQuestion}
            </button>
            <button type="button" disabled={saving} onClick={handleSaveAll} className="btn-primary">
              {saving ? t.app.saving : t.admin.saveQuiz}
            </button>
          </div>
        )}
      </section>

      <BulkImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        existingVariants={variantStats.names}
        onImport={(imported, replaceExisting) => {
          setQuestions((prev) => (replaceExisting ? imported : [...prev, ...imported]));
          setHasUnsavedChanges(true);
          setSavedNotice(false);
        }}
      />

      {/* Floating Bottom Save Dock — Always Reachable While Editing Any Question */}
      {(hasUnsavedChanges || saving || savedNotice || Boolean(error)) && (
        <div
          role="region"
          aria-label={t.admin.saveQuiz}
          className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-xl"
        >
          <div className="sheet rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 border border-[#E5E2D9]/80 shadow-xl">
            <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-sm">
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  error
                    ? 'bg-[#9E2A2B]'
                    : savedNotice && !hasUnsavedChanges
                      ? 'bg-[#1F6B48]'
                      : 'bg-[#9A6316]'
                }`}
              />
              <span
                className={`font-medium truncate ${
                  error
                    ? 'text-[#9E2A2B]'
                    : savedNotice && !hasUnsavedChanges
                      ? 'text-[#1F6B48]'
                      : 'text-[#181A1F]'
                }`}
              >
                {error
                  ? error
                  : savedNotice && !hasUnsavedChanges
                    ? t.admin.savedSuccess
                    : t.admin.unsavedChangesLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline font-mono-tabular text-[11px] px-1.5 py-0.5 rounded bg-[#EFEDE6] text-[#767D8A]">
                Ctrl+S
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAll()}
                className="btn-primary text-xs sm:text-sm py-1.5 px-4"
              >
                {saving ? t.app.saving : t.app.save}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
