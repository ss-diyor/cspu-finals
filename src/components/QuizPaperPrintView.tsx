import React, { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type { QuestionDraft, Quiz } from '../types/quiz';
import { buildPrintableVariants } from '../lib/quizAuditExport';
import { ToggleSwitch } from './ToggleSwitch';

interface QuizPaperPrintViewProps {
  quiz: Quiz;
  questions: QuestionDraft[];
  variantNames: string[];
  onClose: () => void;
}

export const QuizPaperPrintView: React.FC<QuizPaperPrintViewProps> = ({
  quiz,
  questions,
  variantNames,
  onClose,
}) => {
  const { t } = useI18n();
  const [variantScope, setVariantScope] = useState<string>('');
  const [copies, setCopies] = useState<number>(2);
  const [limit, setLimit] = useState<number>(0);
  const [shuffleQ, setShuffleQ] = useState<boolean>(true);
  const [shuffleOpt, setShuffleOpt] = useState<boolean>(true);
  const [includeKey, setIncludeKey] = useState<boolean>(true);
  const [seedBase, setSeedBase] = useState<number>(101);

  const papers = useMemo(
    () =>
      buildPrintableVariants(questions, {
        variantScope: variantScope || null,
        copies,
        limit: limit > 0 ? limit : null,
        shuffleQuestions: shuffleQ,
        shuffleOptions: shuffleOpt,
        seedBase,
      }),
    [questions, variantScope, copies, limit, shuffleQ, shuffleOpt, seedBase]
  );

  const maxQuestionCount = Math.max(0, ...papers.map((p) => p.questions.length));

  return (
    <div className="space-y-6 pb-12">
      {/* Screen-Only Print Configuration Panel */}
      <section className="no-print sheet rounded-2xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost text-xs px-0 mb-1"
            >
              {t.adminPro.paperBackToEditor}
            </button>
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.adminPro.paperTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl leading-relaxed">
              {t.adminPro.paperLead}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSeedBase((s) => s + 17)}
              className="btn-secondary min-h-[42px] text-xs sm:text-sm px-3.5"
            >
              {t.adminPro.refreshBtn}
            </button>
            <button
              type="button"
              disabled={maxQuestionCount === 0}
              onClick={() => window.print()}
              className="btn-primary min-h-[42px] text-xs sm:text-sm px-5"
            >
              {t.adminPro.paperPrintNow}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {variantNames.length > 0 && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.adminPro.paperVariantScope}
              </label>
              <select
                value={variantScope}
                onChange={(e) => setVariantScope(e.target.value)}
                className="field-input text-sm cursor-pointer"
              >
                <option value="">{t.adminPro.paperAllVariants}</option>
                {variantNames.map((v) => (
                  <option key={v} value={v}>
                    {t.admin.variantLabel} {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.adminPro.paperCopiesLabel}
            </label>
            <div className="grid grid-cols-4 gap-1.5 bg-[#EFEDE6] p-1 rounded-xl">
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCopies(n)}
                  className={`py-2 rounded-lg font-mono-tabular text-xs font-bold cursor-pointer transition-colors ${
                    copies === n
                      ? 'bg-[#1D3557] text-[#FFFFFF]'
                      : 'bg-transparent text-[#4E5563]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.adminPro.paperLimitLabel}
            </label>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="field-input text-sm cursor-pointer"
            >
              <option value={0}>
                {t.adminPro.paperLimitAll.replace('{count}', String(questions.length))}
              </option>
              {[10, 15, 20, 25, 30, 50]
                .filter((n) => n < questions.length)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl bg-[#F2F0EA]">
            <ToggleSwitch
              checked={shuffleQ}
              onChange={setShuffleQ}
              label={t.adminPro.paperShuffleQ}
            />
          </div>
          <div className="rounded-xl bg-[#F2F0EA]">
            <ToggleSwitch
              checked={shuffleOpt}
              onChange={setShuffleOpt}
              label={t.adminPro.paperShuffleOpt}
            />
          </div>
          <div className="rounded-xl bg-[#F2F0EA]">
            <ToggleSwitch
              checked={includeKey}
              onChange={setIncludeKey}
              label={t.adminPro.paperIncludeKey}
            />
          </div>
        </div>
      </section>

      {/* Printable A4 Exam Sheets */}
      {papers.map((paper, idx) => (
        <article
          key={paper.code}
          className={`print-sheet sheet rounded-2xl p-6 sm:p-10 space-y-6 bg-[#FFFFFF] text-[#181A1F] ${
            idx > 0 ? 'print-break-before' : ''
          }`}
        >
          <div className="rounded-xl bg-[#F6F5F0] p-5 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#1D3557]">
                CSPU Finals · {quiz.subject || t.app.title}
              </div>
              <h2 className="font-academic text-2xl sm:text-3xl font-bold text-[#181A1F]">
                {quiz.title}
              </h2>
            </div>
            <div className="text-right space-y-1">
              <span className="inline-block px-3 py-1 rounded-lg bg-[#1D3557] text-[#FFFFFF] font-mono-tabular text-xs font-bold tracking-wider">
                {t.adminPro.paperVariantHeader.replace('{code}', paper.code)}
              </span>
              <div className="font-mono-tabular text-xs text-[#4E5563]">
                {t.adminPro.paperQuestionsCount
                  .replace('{count}', String(paper.questions.length))
                  .replace('{points}', String(paper.totalPoints))}
              </div>
            </div>
          </div>

          <div className="font-mono-tabular text-xs text-[#4E5563] px-1">
            {t.adminPro.paperStudentLine}
          </div>

          <div className="space-y-4">
            {paper.questions.map((q) => (
              <div
                key={q.number}
                className="print-avoid-break rounded-xl bg-[#F8F7F3] p-4 space-y-2.5"
              >
                <div className="text-sm font-semibold text-[#181A1F] leading-snug">
                  <span className="font-mono-tabular text-[#1D3557] mr-2">{q.number}.</span>
                  {q.prompt}
                </div>
                {q.imageUrl && (
                  <div className="pl-4">
                    <img
                      src={q.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="max-h-52 w-auto rounded object-contain bg-[#FFFFFF] p-1"
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-4">
                  {q.options.map((opt) => (
                    <div key={opt.letter} className="text-xs sm:text-sm text-[#181A1F] leading-snug">
                      <span className="font-mono-tabular font-bold text-[#1D3557] mr-1.5">
                        {opt.letter})
                      </span>
                      {opt.text}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </article>
      ))}

      {/* Separate Teacher Answer Key Sheet */}
      {includeKey && maxQuestionCount > 0 && (
        <article className="print-sheet print-break-before sheet rounded-2xl p-6 sm:p-10 space-y-5 bg-[#FFFFFF] text-[#181A1F]">
          <div className="rounded-xl bg-[#F6F5F0] p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#1D3557]">
                {t.adminPro.paperKeyTitle}
              </div>
              <h2 className="font-academic text-2xl font-bold text-[#181A1F] mt-0.5">
                {quiz.title}
              </h2>
            </div>
            <div className="font-mono-tabular text-xs font-semibold text-[#4E5563]">
              CSPU Finals
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono-tabular text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#EFEDE6] text-[#181A1F]">
                  <th className="py-2.5 px-3 rounded-l-lg">#</th>
                  {papers.map((p, i) => (
                    <th
                      key={p.code}
                      className={`py-2.5 px-3 ${i === papers.length - 1 ? 'rounded-r-lg' : ''}`}
                    >
                      {t.adminPro.paperVariantHeader.replace('{code}', p.code)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: maxQuestionCount }, (_, idx) => (
                  <tr
                    key={idx}
                    className={idx % 2 === 0 ? 'bg-[#FFFFFF]' : 'bg-[#F8F7F3]'}
                  >
                    <td className="py-2 px-3 font-bold text-[#4E5563]">{idx + 1}</td>
                    {papers.map((p) => {
                      const item = p.questions[idx];
                      return (
                        <td key={p.code} className="py-2 px-3 font-bold text-[#1D3557]">
                          {item ? item.correctLetters.join(', ') || '-' : '-'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}
    </div>
  );
};
