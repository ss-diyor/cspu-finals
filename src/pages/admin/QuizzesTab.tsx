import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type { Quiz } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { Modal } from '../../components/Modal';
import { ToggleSwitch } from '../../components/ToggleSwitch';
import { BrandLoader } from '../../components/BrandLoader';

interface QuizzesTabProps {
  onEditQuiz: (quizId: string) => void;
}

export const QuizzesTab: React.FC<QuizzesTabProps> = ({ onEditQuiz }) => {
  const { t, errorText } = useI18n();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setQuizzes(await quizService.listQuizzes());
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

  const handleDelete = async (quiz: Quiz) => {
    if (!window.confirm(`${t.app.confirmDelete}\n${quiz.title}`)) return;
    try {
      await quizService.deleteQuiz(quiz.id);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.admin.quizzesTitle}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1 max-w-2xl">{t.admin.quizzesLead}</p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="btn-primary">
          {t.admin.newQuiz}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="sheet rounded-lg p-12">
          <BrandLoader size="sm" />
        </div>
      ) : quizzes.length === 0 ? (
        <div className="sheet rounded-lg p-12 text-center space-y-4">
          <p className="text-sm text-[#4E5563]">{t.app.noData}</p>
          <button type="button" onClick={() => setModalOpen(true)} className="btn-primary text-sm">
            {t.admin.newQuiz}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {quizzes.map((q) => (
            <div
              key={q.id}
              className="sheet rounded-lg p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`px-2.5 py-0.5 rounded font-medium ${
                      q.is_public
                        ? 'bg-[#E5F2EC] text-[#1F6B48]'
                        : 'bg-[#EFEDE6] text-[#767D8A]'
                    }`}
                  >
                    {q.is_public ? t.admin.publicBadge : t.admin.privateBadge}
                  </span>
                  {q.subject && (
                    <span className="px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] font-medium">
                      {q.subject}
                    </span>
                  )}
                  <span className="font-mono-tabular px-2.5 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F]">
                    {q.question_count ?? 0} {t.admin.questionsHeading.toLowerCase()}
                  </span>
                  {q.variant_counts && Object.keys(q.variant_counts).length > 0 && (
                    <span className="font-mono-tabular px-2.5 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                      {Object.keys(q.variant_counts).length} {t.admin.variantsHeading.toLowerCase()}:{' '}
                      {Object.keys(q.variant_counts).join(', ')}
                    </span>
                  )}
                  <span className="font-mono-tabular px-2.5 py-0.5 rounded bg-[#EFEDE6] text-[#4E5563]">
                    {q.default_time_limit_sec} {t.app.secondsShort}
                  </span>
                </div>

                <h2 className="font-academic text-xl font-semibold text-[#181A1F]">{q.title}</h2>
                {q.description && <p className="text-sm text-[#4E5563]">{q.description}</p>}

                <div className="flex flex-wrap gap-1.5 pt-1 text-xs text-[#4E5563]">
                  {q.show_who_voted && (
                    <span className="px-2 py-0.5 rounded bg-[#F6F5F0]">
                      {t.admin.settingShowWhoVoted}
                    </span>
                  )}
                  {q.shuffle_options && (
                    <span className="px-2 py-0.5 rounded bg-[#F6F5F0]">
                      {t.admin.settingShuffleOptions}
                    </span>
                  )}
                  {q.allow_multiple_answers && (
                    <span className="px-2 py-0.5 rounded bg-[#F6F5F0]">
                      {t.admin.settingMultiple}
                    </span>
                  )}
                  {q.allow_revoting && (
                    <span className="px-2 py-0.5 rounded bg-[#F6F5F0]">
                      {t.admin.settingRevoting}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEditQuiz(q.id)}
                    className="btn-primary text-sm py-2 px-4"
                  >
                    {t.app.edit}
                  </button>
                  <button
                    type="button"
                    disabled={togglingId === q.id}
                    onClick={() => void handleTogglePublic(q)}
                    className={`text-xs font-medium py-2 px-3 rounded-md cursor-pointer transition-colors ${
                      q.is_public
                        ? 'bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E5E2D9]'
                        : 'bg-[#E5F2EC] text-[#1F6B48] hover:bg-[#EFEDE6]'
                    }`}
                  >
                    {q.is_public ? t.admin.makePrivate : t.admin.makePublic}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(q)}
                  className="btn-ghost text-xs text-[#9E2A2B] hover:bg-[#F8E8E8]"
                >
                  {t.app.delete}
                </button>
              </div>
            </div>
          ))}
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
    </div>
  );
};
