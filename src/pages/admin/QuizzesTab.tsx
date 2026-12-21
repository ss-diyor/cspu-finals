import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { QuestionDraft, Quiz, QuizSession } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDateTime } from '../../lib/format';
import { Modal } from '../../components/Modal';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';
import {
  SubjectFolderCard,
  getDefaultFolderColor,
  readStoredFolderColors,
  saveStoredFolderColors,
  type FolderColorId,
} from '../../components/SubjectFolderCard';

interface QuizzesTabProps {
  onEditQuiz: (quizId: string) => void;
  onOpenItemLab?: (quizId: string) => void;
}

type QuizVisibilityFilter = 'all' | 'public' | 'private' | 'archived';
type QuizSortMode = 'updated' | 'questions' | 'sessions' | 'title';
type QuizViewMode = 'folders' | 'cards';

const QUIZ_VIEW_MODE_STORAGE_KEY = 'cspu_quiz_bank_view_v1';
const UNCATEGORIZED_SUBJECT_KEY = '__uncategorized__';

function readStoredViewMode(): QuizViewMode {
  try {
    return window.localStorage.getItem(QUIZ_VIEW_MODE_STORAGE_KEY) === 'cards' ? 'cards' : 'folders';
  } catch {
    return 'folders';
  }
}

interface QuizUsageStats {
  sessions: number;
  participants: number;
}

interface SubjectFolderGroup {
  key: string;
  subjectValue: string;
  title: string;
  quizzes: Quiz[];
  totalQuestions: number;
  publicCount: number;
  totalSessions: number;
  latestUpdatedMs: number;
  archivedOnly: boolean;
}

export const QuizzesTab: React.FC<QuizzesTabProps> = ({ onEditQuiz, onOpenItemLab }) => {
  const { t, locale, errorText } = useI18n();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; quizId?: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  // Archive Modal state
  const [archiveTarget, setArchiveTarget] = useState<Quiz | null>(null);
  const [archiveNote, setArchiveNote] = useState('');
  const [archiveCreateFresh, setArchiveCreateFresh] = useState(true);
  const [archiveKeepPublic, setArchiveKeepPublic] = useState(false);
  const [archiving, setArchiving] = useState(false);

  // Filters, sorting & subject folders state
  const [visibilityFilter, setVisibilityFilter] = useState<QuizVisibilityFilter>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<QuizSortMode>('updated');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<QuizViewMode>(readStoredViewMode);
  const [openSubjectKey, setOpenSubjectKey] = useState<string | null>(null);
  const [stageCoverOpen, setStageCoverOpen] = useState<boolean>(false);
  const [folderColors, setFolderColors] = useState<Record<string, FolderColorId>>(
    readStoredFolderColors
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(QUIZ_VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // ignore storage errors
    }
  }, [viewMode]);

  // Smoothly animate the 3D folder cover swinging open right after entering an opened folder
  useEffect(() => {
    if (!openSubjectKey) {
      setStageCoverOpen(false);
      return;
    }
    setStageCoverOpen(false);
    const tid = window.setTimeout(() => setStageCoverOpen(true), 50);
    return () => window.clearTimeout(tid);
  }, [openSubjectKey]);

  const handleSetFolderColor = (key: string, next: FolderColorId) => {
    setFolderColors((prev) => {
      const updated = { ...prev, [key]: next };
      saveStoredFolderColors(updated);
      return updated;
    });
  };

  // Create quiz modal state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const [quizList, sessionList] = await Promise.all([
          quizService.listQuizzes(),
          quizService.listSessions().catch(() => [] as QuizSession[]),
        ]);
        setQuizzes(quizList);
        setSessions(sessionList);
        setError(null);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [errorText]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const usageByQuiz = useMemo(() => {
    const map = new Map<string, QuizUsageStats>();
    for (const s of sessions) {
      const prev = map.get(s.quiz_id) ?? { sessions: 0, participants: 0 };
      map.set(s.quiz_id, {
        sessions: prev.sessions + 1,
        participants: prev.participants + (s.participant_count ?? 0),
      });
    }
    return map;
  }, [sessions]);

  const activeQuizzes = useMemo(() => quizzes.filter((q) => !q.is_archived), [quizzes]);
  const archivedCount = quizzes.length - activeQuizzes.length;
  const publicCount = useMemo(
    () => activeQuizzes.filter((q) => Boolean(q.is_public)).length,
    [activeQuizzes]
  );
  const privateCount = activeQuizzes.length - publicCount;
  const totalQuestions = useMemo(
    () => activeQuizzes.reduce((sum, q) => sum + (q.question_count ?? 0), 0),
    [activeQuizzes]
  );
  const totalSessionsRun = useMemo(() => {
    let total = 0;
    for (const q of quizzes) {
      total += usageByQuiz.get(q.id)?.sessions ?? 0;
    }
    return total;
  }, [quizzes, usageByQuiz]);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const q of quizzes) {
      const trimmed = q.subject.trim();
      if (trimmed) set.add(trimmed);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [quizzes]);

  const filteredQuizzes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = quizzes.filter((q) => {
      const isArch = Boolean(q.is_archived);
      if (visibilityFilter === 'archived') {
        if (!isArch) return false;
      } else {
        if (isArch) return false;
        if (visibilityFilter === 'public' && !q.is_public) return false;
        if (visibilityFilter === 'private' && q.is_public) return false;
      }
      if (viewMode === 'cards' && subjectFilter !== 'all' && q.subject.trim() !== subjectFilter) {
        return false;
      }
      if (!query) return true;
      const haystack = [
        q.title,
        q.subject,
        q.description,
        q.archive_note ?? '',
        ...Object.keys(q.variant_counts ?? {}),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === 'questions') {
        const diff = (b.question_count ?? 0) - (a.question_count ?? 0);
        if (diff !== 0) return diff;
      } else if (sortMode === 'sessions') {
        const diff =
          (usageByQuiz.get(b.id)?.sessions ?? 0) - (usageByQuiz.get(a.id)?.sessions ?? 0);
        if (diff !== 0) return diff;
      } else if (sortMode === 'title') {
        return a.title.localeCompare(b.title);
      }
      const timeB = Date.parse(b.updated_at || b.created_at) || 0;
      const timeA = Date.parse(a.updated_at || a.created_at) || 0;
      return timeB - timeA;
    });
    return sorted;
  }, [quizzes, visibilityFilter, subjectFilter, sortMode, searchQuery, usageByQuiz, viewMode]);

  const subjectFolders = useMemo<SubjectFolderGroup[]>(() => {
    const map = new Map<string, SubjectFolderGroup>();
    for (const q of filteredQuizzes) {
      const trimmed = q.subject.trim();
      const key = trimmed || UNCATEGORIZED_SUBJECT_KEY;
      const existing = map.get(key);
      const qCount = q.question_count ?? 0;
      const sessCount = usageByQuiz.get(q.id)?.sessions ?? 0;
      const updatedMs = Date.parse(q.updated_at || q.created_at) || 0;
      if (existing) {
        existing.quizzes.push(q);
        existing.totalQuestions += qCount;
        if (q.is_public && !q.is_archived) existing.publicCount += 1;
        existing.totalSessions += sessCount;
        if (updatedMs > existing.latestUpdatedMs) existing.latestUpdatedMs = updatedMs;
        if (!q.is_archived) existing.archivedOnly = false;
      } else {
        map.set(key, {
          key,
          subjectValue: trimmed,
          title: trimmed || t.admin.quizzesUncategorizedFolder,
          quizzes: [q],
          totalQuestions: qCount,
          publicCount: q.is_public && !q.is_archived ? 1 : 0,
          totalSessions: sessCount,
          latestUpdatedMs: updatedMs,
          archivedOnly: Boolean(q.is_archived),
        });
      }
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (sortMode === 'questions') {
        const diff = b.totalQuestions - a.totalQuestions;
        if (diff !== 0) return diff;
      } else if (sortMode === 'sessions') {
        const diff = b.totalSessions - a.totalSessions;
        if (diff !== 0) return diff;
      } else if (sortMode === 'title') {
        return a.title.localeCompare(b.title);
      }
      return b.latestUpdatedMs - a.latestUpdatedMs;
    });
    return list;
  }, [filteredQuizzes, sortMode, usageByQuiz, t.admin.quizzesUncategorizedFolder]);

  const activeFolder = useMemo(() => {
    if (!openSubjectKey) return null;
    return subjectFolders.find((f) => f.key === openSubjectKey) ?? null;
  }, [openSubjectKey, subjectFolders]);

  const openCreateModalWithSubject = (prefillSubject = '') => {
    setTitle('');
    setSubject(prefillSubject);
    setDescription('');
    setIsPublic(false);
    setModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const created = await quizService.createQuiz({
        title,
        subject,
        description,
        is_public: isPublic,
      });
      setModalOpen(false);
      setTitle('');
      setSubject('');
      setDescription('');
      setIsPublic(false);
      onEditQuiz(created.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePublic = async (quiz: Quiz) => {
    setTogglingId(quiz.id);
    setError(null);
    try {
      await quizService.updateQuiz(quiz.id, { is_public: !quiz.is_public });
      setQuizzes((prev) =>
        prev.map((q) => (q.id === quiz.id ? { ...q, is_public: !q.is_public } : q))
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setTogglingId(null);
    }
  };

  const handleDuplicate = async (quiz: Quiz) => {
    setDuplicatingId(quiz.id);
    setError(null);
    setNotice(null);
    try {
      const bundle = await quizService.getQuizWithQuestions(quiz.id);
      const copyTitle = `${bundle.quiz.title} (${t.admin.quizCopySuffix})`;
      const created = await quizService.createQuiz({
        title: copyTitle,
        subject: bundle.quiz.subject,
        description: bundle.quiz.description,
        is_public: false,
        show_who_voted: bundle.quiz.show_who_voted,
        allow_multiple_answers: bundle.quiz.allow_multiple_answers,
        allow_revoting: bundle.quiz.allow_revoting,
        shuffle_options: bundle.quiz.shuffle_options,
        shuffle_questions: bundle.quiz.shuffle_questions,
        default_time_limit_sec: bundle.quiz.default_time_limit_sec,
        reveal_delay_sec: bundle.quiz.reveal_delay_sec,
        show_explanation_mode: bundle.quiz.show_explanation_mode,
        auto_advance_when_all_voted: bundle.quiz.auto_advance_when_all_voted,
      });

      if (bundle.questions.length > 0) {
        const drafts: QuestionDraft[] = bundle.questions.map((item) => ({
          variant: item.variant ?? null,
          prompt: item.prompt,
          image_url: item.image_url,
          options: item.options.map((opt) => ({ id: opt.id, text: opt.text })),
          correct_option_ids: [...item.correct_option_ids],
          allow_multiple_override: item.allow_multiple_override,
          time_limit_sec: item.time_limit_sec,
          explanation: item.explanation,
          explanation_attachment_url: item.explanation_attachment_url,
          explanation_attachment_name: item.explanation_attachment_name,
          points: item.points,
        }));
        await quizService.saveQuizQuestions(created.id, drafts);
      }

      await load(true);
      setNotice({
        text: t.admin.quizDuplicatedNotice.replace('{title}', copyTitle),
        quizId: created.id,
      });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setDuplicatingId(null);
    }
  };

  const openArchiveModal = (quiz: Quiz) => {
    setArchiveTarget(quiz);
    setArchiveNote('');
    setArchiveCreateFresh(true);
    setArchiveKeepPublic(Boolean(quiz.is_public));
    setError(null);
  };

  const handleConfirmArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveTarget) return;
    setArchiving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await quizService.archiveQuiz(archiveTarget.id, {
        note: archiveNote.trim() || null,
        createReplacement: archiveCreateFresh,
        keepPublicOnNew: archiveKeepPublic,
      });
      const archivedTitle = archiveTarget.title;
      setArchiveTarget(null);
      setArchiveNote('');
      if (res.replacementQuizId) {
        onEditQuiz(res.replacementQuizId);
        return;
      }
      await load(true);
      setNotice({
        text: t.admin.quizArchivedNotice.replace('{title}', archivedTitle),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('QUIZ_ARCHIVE_MIGRATION_REQUIRED')) {
        setError(t.admin.quizArchiveMigrationRequired);
      } else {
        setError(errorText(err));
      }
    } finally {
      setArchiving(false);
    }
  };

  const handleRestore = async (quiz: Quiz) => {
    setRestoringId(quiz.id);
    setError(null);
    setNotice(null);
    try {
      await quizService.restoreQuiz(quiz.id);
      await load(true);
      setNotice({
        text: t.admin.quizRestoredNotice.replace('{title}', quiz.title),
        quizId: quiz.id,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('QUIZ_ARCHIVE_MIGRATION_REQUIRED')) {
        setError(t.admin.quizArchiveMigrationRequired);
      } else {
        setError(errorText(err));
      }
    } finally {
      setRestoringId(null);
    }
  };

  const handleDelete = async (quiz: Quiz) => {
    if (!window.confirm(`${t.app.confirmDelete}\n${quiz.title}`)) return;
    try {
      await quizService.deleteQuiz(quiz.id);
      await load(true);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.admin.quizzesTitle}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1 max-w-2xl">{t.admin.quizzesLead}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void load(true)}
            className="btn-secondary text-xs sm:text-sm py-2 px-3.5"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className={`w-4 h-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            <span>{t.adminPro.refreshBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModalWithSubject(activeFolder?.subjectValue ?? '')}
            className="btn-primary text-sm"
          >
            {t.admin.newQuiz}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3"
        >
          <span className="font-medium">{notice.text}</span>
          <div className="flex items-center gap-2 shrink-0">
            {notice.quizId && (
              <button
                type="button"
                onClick={() => onEditQuiz(notice.quizId!)}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#1F6B48] hover:opacity-90 cursor-pointer"
              >
                {t.app.edit}
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label={t.app.close}
              className="text-xs font-medium px-2 py-1 rounded-md text-[#1F6B48] hover:bg-[#FFFFFF]/60 cursor-pointer"
            >
              {t.app.close}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="sheet rounded-xl p-12">
          <BrandLoader size="sm" />
        </div>
      ) : quizzes.length === 0 ? (
        <div className="sheet rounded-xl p-12 text-center space-y-4">
          <p className="text-sm text-[#4E5563]">{t.app.noData}</p>
          <button
            type="button"
            onClick={() => openCreateModalWithSubject(activeFolder?.subjectValue ?? '')}
            className="btn-primary text-sm"
          >
            {t.admin.newQuiz}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Compact 4-Metric Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="text-[11px] font-medium text-[#767D8A] truncate">
                {t.admin.quizzesStatTotal}
              </div>
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#181A1F] mt-0.5">
                {activeQuizzes.length}
              </div>
            </div>

            <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="text-[11px] font-medium text-[#767D8A] truncate">
                {t.admin.quizzesStatPublic}
              </div>
              <div
                className={`font-mono-tabular text-xl sm:text-2xl font-bold mt-0.5 ${
                  publicCount > 0 ? 'text-[#1F6B48]' : 'text-[#181A1F]'
                }`}
              >
                {publicCount}
              </div>
            </div>

            <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="text-[11px] font-medium text-[#767D8A] truncate">
                {t.admin.quizzesStatQuestions}
              </div>
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#1D3557] mt-0.5">
                {totalQuestions}
              </div>
            </div>

            <div className="sheet rounded-xl px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="text-[11px] font-medium text-[#767D8A] truncate">
                {t.admin.quizzesStatSessions}
              </div>
              <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#181A1F] mt-0.5">
                {totalSessionsRun}
              </div>
            </div>
          </div>

          {/* Filter, Subject, Sort & Search Toolbar */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="overflow-x-auto no-scrollbar max-w-full pb-0.5">
              <LiquidSegmentedControl<QuizVisibilityFilter>
                value={visibilityFilter}
                onChange={setVisibilityFilter}
                options={[
                  { value: 'all', label: `${t.app.all} (${activeQuizzes.length})` },
                  { value: 'public', label: `${t.admin.publicBadge} (${publicCount})` },
                  { value: 'private', label: `${t.admin.privateBadge} (${privateCount})` },
                  { value: 'archived', label: `${t.admin.quizArchiveTab} (${archivedCount})` },
                ]}
                className="inline-flex items-center gap-1 self-start"
                itemClassName="px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
              />
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 w-full xl:w-auto">
              <div className="self-start sm:self-auto">
                <LiquidSegmentedControl<QuizViewMode>
                  value={viewMode}
                  onChange={(next) => {
                    setViewMode(next);
                    if (next === 'cards') setOpenSubjectKey(null);
                  }}
                  options={[
                    { value: 'folders', label: t.admin.quizzesViewFolders },
                    { value: 'cards', label: t.admin.quizzesViewCards },
                  ]}
                  className="inline-flex items-center gap-1"
                  itemClassName="px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                />
              </div>

              {viewMode === 'cards' && subjects.length >= 2 && (
                <div className="relative sm:w-44">
                  <select
                    aria-label={t.admin.quizzesAllSubjects}
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="field-input text-xs sm:text-sm py-2 pr-8 w-full cursor-pointer"
                  >
                    <option value="all">{t.admin.quizzesAllSubjects}</option>
                    {subjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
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
              )}

              <div className="relative sm:w-44">
                <select
                  aria-label={t.admin.quizzesSortLabel}
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as QuizSortMode)}
                  className="field-input text-xs sm:text-sm py-2 pr-8 w-full cursor-pointer"
                >
                  <option value="updated">{t.admin.quizzesSortUpdated}</option>
                  <option value="questions">{t.admin.quizzesSortQuestions}</option>
                  <option value="sessions">{t.admin.quizzesSortSessions}</option>
                  <option value="title">{t.admin.quizzesSortTitle}</option>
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

              <div className="w-full sm:w-60 lg:w-64">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.admin.quizzesSearchPlaceholder}
                  className="field-input text-xs sm:text-sm py-2"
                />
              </div>
            </div>
          </div>

          {/* Quiz Folders Shelf, Opened Folder Stage, or Flat Cards Grid */}
          {(() => {
            const renderQuizCard = (q: Quiz) => {
              const questionCount = q.question_count ?? 0;
              const variantEntries = Object.entries(q.variant_counts ?? {}).sort(([a], [b]) =>
                a.localeCompare(b, undefined, { numeric: true })
              );
              const usage = usageByQuiz.get(q.id) ?? { sessions: 0, participants: 0 };
              const activeRules: string[] = [];
              if (q.shuffle_questions) activeRules.push(t.admin.settingShuffleQuestions);
              if (q.shuffle_options) activeRules.push(t.admin.settingShuffleOptions);
              if (q.allow_multiple_answers) activeRules.push(t.admin.settingMultiple);
              if (q.allow_revoting) activeRules.push(t.admin.settingRevoting);
              if (q.show_who_voted) activeRules.push(t.admin.settingShowWhoVoted);

              const isBusyToggling = togglingId === q.id;
              const isBusyDuplicating = duplicatingId === q.id;
              const isBusyRestoring = restoringId === q.id;
              const isArchived = Boolean(q.is_archived);

              return (
                <article
                  key={q.id}
                  className={`sheet rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4 transition-all duration-150 hover:-translate-y-[1px] ${
                    isArchived ? 'opacity-90' : ''
                  }`}
                >
                  <div className="space-y-3">
                    {/* Tier 1: Visibility/Archive, Subject, Empty Indicator & Updated Timestamp */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                        {isArchived ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-semibold bg-[#F7EFE1] text-[#9A6316]">
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full shrink-0 bg-[#9A6316]"
                            />
                            <span>{t.admin.quizArchivedBadge}</span>
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-semibold ${
                              q.is_public
                                ? 'bg-[#E5F2EC] text-[#1F6B48]'
                                : 'bg-[#EFEDE6] text-[#4E5563]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                q.is_public ? 'bg-[#1F6B48]' : ''
                              }`}
                              style={
                                !q.is_public
                                  ? { backgroundColor: 'var(--ink-muted)' }
                                  : undefined
                              }
                            />
                            <span>{q.is_public ? t.admin.publicBadge : t.admin.privateBadge}</span>
                          </span>
                        )}

                        {q.subject.trim() && (
                          <span className="px-2.5 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557] font-semibold">
                            {q.subject.trim()}
                          </span>
                        )}

                        {questionCount === 0 && (
                          <span className="px-2.5 py-0.5 rounded-md bg-[#F7EFE1] text-[#9A6316] font-semibold">
                            {t.admin.quizEmptyBadge}
                          </span>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1 text-[11.5px] font-mono-tabular text-[#767D8A] shrink-0">
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="w-3.5 h-3.5 shrink-0"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <rect x="3" y="5" width="18" height="16" rx="2.5" />
                          <path d="M8 3v4" />
                          <path d="M16 3v4" />
                          <path d="M3 10h18" />
                        </svg>
                        <span>{formatDateTime(q.updated_at || q.created_at, locale)}</span>
                      </span>
                    </div>

                    {/* Tier 2: Focal Academic Title & Description */}
                    <div className="space-y-1">
                      <h2 className="font-academic text-lg sm:text-[20px] font-semibold text-[#181A1F] leading-snug break-words">
                        {q.title}
                      </h2>
                      {q.description.trim() && (
                        <p className="text-sm text-[#4E5563] leading-relaxed line-clamp-2 break-words">
                          {q.description.trim()}
                        </p>
                      )}
                      {isArchived && q.archive_note && (
                        <div className="rounded-lg bg-[#F7EFE1] text-[#9A6316] px-3 py-1.5 text-xs font-medium mt-1.5">
                          {q.archive_note}
                          {q.archived_at ? ` · ${formatDateTime(q.archived_at, locale)}` : ''}
                        </div>
                      )}
                    </div>

                    {/* Tier 3: Structured Scannable Specs Strip */}
                    <div className="surface-subtle rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#4E5563]">
                      <span className="inline-flex items-center gap-1.5">
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="w-3.5 h-3.5 shrink-0 text-[#767D8A]"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
                          <path d="m3 12 9 4.5 9-4.5" />
                          <path d="m3 16.5 9 4.5 9-4.5" />
                        </svg>
                        <span className="font-mono-tabular font-semibold text-[#181A1F]">
                          {questionCount}
                        </span>
                        <span className="text-[#767D8A]">{t.adminPro.questionsUnit}</span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="w-3.5 h-3.5 shrink-0 text-[#767D8A]"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 7v5l3 2" />
                        </svg>
                        <span className="font-mono-tabular font-semibold text-[#181A1F]">
                          {q.default_time_limit_sec}
                        </span>
                        <span className="text-[#767D8A]">{t.app.secondsShort}</span>
                      </span>

                      {usage.sessions > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            className="w-3.5 h-3.5 shrink-0 text-[#767D8A]"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 3v18h18" />
                            <path d="M7 15v2" />
                            <path d="M12 11v6" />
                            <path d="M17 7v10" />
                          </svg>
                          <span className="font-mono-tabular font-semibold text-[#181A1F]">
                            {usage.sessions}
                          </span>
                          <span className="text-[#767D8A]">{t.admin.quizSessionsUnit}</span>
                          {usage.participants > 0 && (
                            <>
                              <span className="text-[#767D8A]">·</span>
                              <span className="font-mono-tabular font-semibold text-[#181A1F]">
                                {usage.participants}
                              </span>
                              <span className="text-[#767D8A]">
                                {t.stats.participants.toLowerCase()}
                              </span>
                            </>
                          )}
                        </span>
                      )}

                      {variantEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {variantEntries.slice(0, 4).map(([vName, vCount]) => (
                            <span
                              key={vName}
                              className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]"
                            >
                              {vName} · {vCount}
                            </span>
                          ))}
                          {variantEntries.length > 4 && (
                            <span className="font-mono-tabular text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#EFEDE6] text-[#4E5563]">
                              +{variantEntries.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Tier 4: Quiet Active Quiz Rules */}
                    {activeRules.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {activeRules.map((rule) => (
                          <span
                            key={rule}
                            className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F2F0EA] text-[#4E5563]"
                          >
                            {rule}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Tier 5: Utility Controls Left, Primary Edit CTA Pinned Right */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isArchived ? (
                        <button
                          type="button"
                          disabled={isBusyRestoring}
                          onClick={() => void handleRestore(q)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold py-1.5 px-3 rounded-lg bg-[#E5F2EC] text-[#1F6B48] hover:opacity-90 cursor-pointer transition-opacity disabled:opacity-50"
                        >
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            className="w-3.5 h-3.5 shrink-0"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                            <path d="M3 3v5h5" />
                          </svg>
                          <span>
                            {isBusyRestoring ? t.app.loading : t.admin.quizRestoreBtn}
                          </span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusyToggling}
                            onClick={() => void handleTogglePublic(q)}
                            className={`inline-flex items-center gap-1.5 text-xs font-medium py-1.5 px-2.5 rounded-lg cursor-pointer transition-colors disabled:opacity-50 ${
                              q.is_public
                                ? 'bg-[#EFEDE6] text-[#4E5563] hover:text-[#181A1F]'
                                : 'bg-[#E5F2EC] text-[#1F6B48] hover:opacity-90'
                            }`}
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              className="w-3.5 h-3.5 shrink-0"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              {q.is_public ? (
                                <>
                                  <rect x="4" y="11" width="16" height="10" rx="2" />
                                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                                </>
                              ) : (
                                <>
                                  <circle cx="12" cy="12" r="9" />
                                  <path d="M3 12h18" />
                                  <path d="M12 3a14 14 0 0 1 0 18" />
                                  <path d="M12 3a14 14 0 0 0 0 18" />
                                </>
                              )}
                            </svg>
                            <span>{q.is_public ? t.admin.makePrivate : t.admin.makePublic}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openArchiveModal(q)}
                            className="btn-ghost text-xs py-1.5 px-2.5 text-[#9A6316] hover:bg-[#F7EFE1]"
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              className="w-3.5 h-3.5 shrink-0"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <rect x="3" y="4" width="18" height="4" rx="1" />
                              <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
                              <path d="M10 12h4" />
                            </svg>
                            <span>{t.admin.quizArchiveBtn}</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={isBusyDuplicating}
                        onClick={() => void handleDuplicate(q)}
                        className="btn-ghost text-xs py-1.5 px-2.5 text-[#4E5563] hover:text-[#181A1F] disabled:opacity-50"
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="w-3.5 h-3.5 shrink-0"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <rect x="9" y="9" width="12" height="12" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                        <span>
                          {isBusyDuplicating ? t.admin.quizDuplicating : t.admin.quizDuplicateBtn}
                        </span>
                      </button>

                      {onOpenItemLab && usage.participants > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenItemLab(q.id)}
                          className="btn-ghost text-xs py-1.5 px-2.5 text-[#1D3557]"
                        >
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            className="w-3.5 h-3.5 shrink-0"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 3v18h18" />
                            <path d="m7 15 4-4 3 3 5-6" />
                          </svg>
                          <span>{t.admin.quizAnalyzeBtn}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDelete(q)}
                        className="btn-ghost text-xs py-1.5 px-2.5 text-[#9E2A2B] hover:bg-[#F8E8E8]"
                      >
                        {t.app.delete}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditQuiz(q.id)}
                      className="btn-primary text-xs sm:text-sm py-2 px-4 whitespace-nowrap shrink-0 ml-auto"
                    >
                      {t.app.edit}
                    </button>
                  </div>
                </article>
              );
            };

            const folderLabels = {
              quizzesUnit: t.admin.quizzesFolderQuizzesUnit,
              questionsUnit: t.adminPro.questionsUnit,
              publicBadge: t.admin.publicBadge,
              archivedBadge: t.admin.quizArchivedBadge,
              openHint: t.admin.quizzesFolderOpenHint,
              closeHint: t.admin.quizzesFolderCloseHint,
              colorLabel: t.admin.quizzesFolderColorLabel,
            };

            if (filteredQuizzes.length === 0) {
              return (
                <div className="sheet rounded-xl p-8 text-center space-y-3">
                  <div className="text-sm text-[#767D8A]">{t.admin.quizzesEmptyFilter}</div>
                  {openSubjectKey && (
                    <button
                      type="button"
                      onClick={() => setOpenSubjectKey(null)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {t.admin.quizzesBackToFolders}
                    </button>
                  )}
                </div>
              );
            }

            if (viewMode === 'cards') {
              return (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {filteredQuizzes.map(renderQuizCard)}
                </div>
              );
            }

            if (openSubjectKey) {
              if (!activeFolder) {
                return (
                  <div className="sheet rounded-xl p-8 text-center space-y-3">
                    <div className="text-sm text-[#767D8A]">{t.admin.quizzesEmptyFilter}</div>
                    <button
                      type="button"
                      onClick={() => setOpenSubjectKey(null)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {t.admin.quizzesBackToFolders}
                    </button>
                  </div>
                );
              }

              const activeColor =
                folderColors[activeFolder.key] ?? getDefaultFolderColor(activeFolder.key);

              return (
                <div className="space-y-4">
                  {/* Top Breadcrumb Bar for Opened Subject Folder */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => setOpenSubjectKey(null)}
                      className="btn-secondary text-xs sm:text-sm py-1.5 px-3 inline-flex items-center gap-1.5"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="w-4 h-4 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M19 12H5" />
                        <path d="m12 19-7-7 7-7" />
                      </svg>
                      <span>{t.admin.quizzesBackToFolders}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openCreateModalWithSubject(activeFolder.subjectValue)}
                      className="btn-primary text-xs sm:text-sm py-1.5 px-3.5 inline-flex items-center gap-1.5"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="w-3.5 h-3.5 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      >
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                      <span>{t.admin.quizzesFolderAddQuiz}</span>
                    </button>
                  </div>

                  {/* Interactive Open 3D Translucent Folder Showcase */}
                  <div className="sheet rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 overflow-x-auto">
                    <SubjectFolderCard
                      subjectKey={activeFolder.key}
                      title={activeFolder.title}
                      quizzes={activeFolder.quizzes}
                      totalQuestions={activeFolder.totalQuestions}
                      publicCount={activeFolder.publicCount}
                      archivedOnly={activeFolder.archivedOnly}
                      color={activeColor}
                      onChangeColor={(next) => handleSetFolderColor(activeFolder.key, next)}
                      mode="stage"
                      isOpen={stageCoverOpen}
                      onFolderClick={() => setStageCoverOpen((prev) => !prev)}
                      onQuizCardClick={(quizId) => onEditQuiz(quizId)}
                      labels={folderLabels}
                    />

                    <div className="flex-1 min-w-[220px] space-y-3.5">
                      <div>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#E7EEF6] text-[#1D3557] text-[11px] font-semibold">
                          {activeFolder.quizzes.length} {t.admin.quizzesFolderQuizzesUnit}
                        </span>
                        <h2 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F] mt-2 leading-tight">
                          {activeFolder.title}
                        </h2>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="surface-subtle rounded-xl px-3 py-2.5">
                          <div className="text-[11px] text-[#767D8A] truncate">
                            {t.admin.quizzesStatQuestions}
                          </div>
                          <div className="font-mono-tabular text-lg font-bold text-[#1D3557] mt-0.5">
                            {activeFolder.totalQuestions}
                          </div>
                        </div>

                        <div className="surface-subtle rounded-xl px-3 py-2.5">
                          <div className="text-[11px] text-[#767D8A] truncate">
                            {t.admin.quizzesStatPublic}
                          </div>
                          <div className="font-mono-tabular text-lg font-bold text-[#1F6B48] mt-0.5">
                            {activeFolder.publicCount}
                          </div>
                        </div>

                        <div className="surface-subtle rounded-xl px-3 py-2.5">
                          <div className="text-[11px] text-[#767D8A] truncate">
                            {t.admin.quizzesStatSessions}
                          </div>
                          <div className="font-mono-tabular text-lg font-bold text-[#181A1F] mt-0.5">
                            {activeFolder.totalSessions}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Full Quiz Cards Inside This Subject Folder */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {activeFolder.quizzes.map(renderQuizCard)}
                  </div>
                </div>
              );
            }

            // Default Folders Shelf Grid
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-5">
                {subjectFolders.map((folder) => {
                  const color = folderColors[folder.key] ?? getDefaultFolderColor(folder.key);
                  return (
                    <SubjectFolderCard
                      key={folder.key}
                      subjectKey={folder.key}
                      title={folder.title}
                      quizzes={folder.quizzes}
                      totalQuestions={folder.totalQuestions}
                      publicCount={folder.publicCount}
                      archivedOnly={folder.archivedOnly}
                      color={color}
                      onChangeColor={(next) => handleSetFolderColor(folder.key, next)}
                      mode="shelf"
                      onFolderClick={() => setOpenSubjectKey(folder.key)}
                      labels={folderLabels}
                    />
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.admin.newQuiz}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.quizTitle}
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="field-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.quizSubject}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="field-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.quizDescription}
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="field-input resize-y"
            />
          </div>
          <ToggleSwitch
            checked={isPublic}
            onChange={setIsPublic}
            label={t.admin.settingIsPublic}
            description={t.admin.settingIsPublicDesc}
          />
          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              {t.app.cancel}
            </button>
            <button type="submit" disabled={creating} className="btn-primary">
              {creating ? t.app.saving : t.app.create}
            </button>
          </div>
        </form>
      </Modal>
      {/* Archive Quiz & Optional Fresh Replacement Modal */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => !archiving && setArchiveTarget(null)}
        title={t.admin.quizArchiveModalTitle}
      >
        {archiveTarget && (
          <form onSubmit={handleConfirmArchive} className="space-y-4">
            <div className="surface-subtle rounded-xl p-4 space-y-1">
              <div className="font-academic text-base font-semibold text-[#181A1F]">
                {archiveTarget.title}
              </div>
              <div className="text-xs text-[#4E5563]">
                {t.admin.quizArchiveModalLead.replace(
                  '{count}',
                  String(archiveTarget.question_count ?? 0)
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.quizArchiveNoteLabel}
              </label>
              <input
                type="text"
                maxLength={240}
                value={archiveNote}
                onChange={(e) => setArchiveNote(e.target.value)}
                placeholder={t.admin.quizArchiveNotePlaceholder}
                className="field-input"
              />
            </div>

            <div className="surface-subtle rounded-xl p-4 space-y-3">
              <ToggleSwitch
                checked={archiveCreateFresh}
                onChange={setArchiveCreateFresh}
                label={t.admin.quizArchiveFreshLabel}
                description={t.admin.quizArchiveFreshDesc}
              />

              {archiveCreateFresh && (
                <div className="space-y-3 pt-1">
                  <div className="practice-divider" />
                  <ToggleSwitch
                    checked={archiveKeepPublic}
                    onChange={setArchiveKeepPublic}
                    label={t.admin.quizArchiveFreshPublicLabel}
                    description={t.admin.quizArchiveFreshPublicDesc}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={archiving}
                onClick={() => setArchiveTarget(null)}
                className="btn-secondary text-sm"
              >
                {t.app.cancel}
              </button>
              <button type="submit" disabled={archiving} className="btn-primary text-sm">
                {archiving
                  ? t.app.saving
                  : archiveCreateFresh
                    ? t.admin.quizArchiveConfirmFreshBtn
                    : t.admin.quizArchiveConfirmOnlyBtn}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
