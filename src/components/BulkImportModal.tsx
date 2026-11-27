import React, { useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { QuestionDraft } from '../types/quiz';
import {
  parseQuestionsByFormat,
  SAMPLE_TEMPLATES,
  type ImportFormat,
} from '../lib/bulkImport';
import { downloadTextFile } from '../lib/csvExport';
import { Modal } from './Modal';
import { ToggleSwitch } from './ToggleSwitch';

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  existingVariants?: string[];
  onImport: (questions: QuestionDraft[], replaceExisting: boolean) => void;
}

const FORMATS: Array<{ id: ImportFormat; label: string; accept: string }> = [
  { id: 'md', label: 'Markdown (.md)', accept: '.md,.markdown,.txt' },
  { id: 'csv', label: 'CSV (.csv)', accept: '.csv' },
  { id: 'json', label: 'JSON (.json)', accept: '.json' },
];

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  open,
  onClose,
  existingVariants = [],
  onImport,
}) => {
  const { t } = useI18n();
  const [format, setFormat] = useState<ImportFormat>('md');
  const [rawText, setRawText] = useState('');
  const [defaultVariant, setDefaultVariant] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const parsed = useMemo(
    () => parseQuestionsByFormat(format, rawText, defaultVariant),
    [format, rawText, defaultVariant]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'csv') setFormat('csv');
    else if (ext === 'json') setFormat('json');
    else if (ext === 'md' || ext === 'markdown' || ext === 'txt') setFormat('md');

    const text = await file.text();
    setRawText(text);
    e.target.value = '';
  };

  const handleDownloadSample = () => {
    const sample = SAMPLE_TEMPLATES[format];
    downloadTextFile(sample.filename, sample.content);
  };

  const handleLoadSample = () => {
    setRawText(SAMPLE_TEMPLATES[format].content);
  };

  const handleConfirm = () => {
    if (parsed.questions.length === 0) return;
    onImport(parsed.questions, replaceExisting);
    setRawText('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.admin.bulkTitle}
      subtitle={t.admin.bulkLead}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-[#EFEDE6] p-1 rounded-md gap-1">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormat(f.id)}
                className={`px-3.5 py-1.5 rounded text-sm font-medium cursor-pointer transition-colors ${
                  format === f.id
                    ? 'bg-[#FFFFFF] text-[#181A1F]'
                    : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".md,.markdown,.txt,.csv,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="btn-secondary text-sm"
            >
              {t.admin.bulkUploadFile}
            </button>
            <button type="button" onClick={handleLoadSample} className="btn-ghost text-sm">
              {t.admin.bulkPreview}
            </button>
            <button type="button" onClick={handleDownloadSample} className="btn-secondary text-sm">
              {t.admin.bulkDownloadSample}
            </button>
          </div>
        </div>

        {/* Optional Default Variant selector */}
        <div className="surface-inset rounded-md p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium uppercase tracking-wider text-[#4E5563]">
              {t.admin.bulkTargetVariant}
            </label>
            <div className="flex flex-wrap gap-1">
              {Array.from(new Set([...existingVariants, 'I', 'II', 'III', 'IV'])).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDefaultVariant((curr) => (curr === v ? '' : v))}
                  className={`px-2 py-0.5 rounded text-xs font-mono-tabular cursor-pointer ${
                    defaultVariant === v
                      ? 'bg-[#1D3557] text-[#FFFFFF]'
                      : 'bg-[#FFFFFF] text-[#4E5563] hover:bg-[#E7EEF6]'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            value={defaultVariant}
            onChange={(e) => setDefaultVariant(e.target.value)}
            placeholder={t.admin.variantPlaceholder}
            className="field-input bg-[#FFFFFF] py-2 text-sm"
          />
          <p className="text-xs text-[#767D8A]">{t.admin.bulkTargetVariantHint}</p>
        </div>

        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={10}
          placeholder={SAMPLE_TEMPLATES[format].content}
          className="field-input font-mono-tabular text-xs sm:text-sm leading-relaxed resize-y"
        />

        {/* Validation Summary */}
        {rawText.trim().length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="px-3 py-1 rounded bg-[#E5F2EC] text-[#1F6B48] font-medium font-mono-tabular">
                {t.admin.bulkValidCount}: {parsed.questions.length}
              </span>
              {parsed.errors.length > 0 && (
                <span className="px-3 py-1 rounded bg-[#F8E8E8] text-[#9E2A2B] font-medium font-mono-tabular">
                  {t.admin.bulkErrorCount}: {parsed.errors.length}
                </span>
              )}
            </div>

            {parsed.errors.length > 0 && (
              <div className="bg-[#F8E8E8] text-[#9E2A2B] rounded-md p-4 space-y-1 text-xs">
                {parsed.errors.slice(0, 8).map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}

            {parsed.questions.length > 0 && (
              <div className="bg-[#F6F5F0] rounded-md p-4 max-h-56 overflow-y-auto space-y-3">
                {parsed.questions.slice(0, 12).map((q, idx) => (
                  <div key={idx} className="bg-[#FFFFFF] rounded-md p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-medium text-[#181A1F]">
                        {q.variant && (
                          <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557] mr-2">
                            {t.admin.variantLabel} {q.variant}
                          </span>
                        )}
                        {idx + 1}. {q.prompt}
                      </div>
                      {q.time_limit_sec && (
                        <span className="font-mono-tabular text-xs text-[#4E5563] shrink-0">
                          {q.time_limit_sec} {t.app.secondsShort}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {q.options.map((opt) => {
                        const isRight = q.correct_option_ids.includes(opt.id);
                        return (
                          <span
                            key={opt.id}
                            className={`text-xs px-2 py-0.5 rounded ${
                              isRight
                                ? 'bg-[#E5F2EC] text-[#1F6B48] font-medium'
                                : 'bg-[#EFEDE6] text-[#4E5563]'
                            }`}
                          >
                            {opt.text}
                          </span>
                        );
                      })}
                    </div>
                    {q.explanation && (
                      <div className="text-xs text-[#4E5563] mt-2">{q.explanation}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <ToggleSwitch
          checked={replaceExisting}
          onChange={setReplaceExisting}
          label={t.admin.bulkReplaceExisting}
        />

        <div className="flex items-center justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            {t.app.cancel}
          </button>
          <button
            type="button"
            disabled={parsed.questions.length === 0}
            onClick={handleConfirm}
            className="btn-primary"
          >
            {t.admin.bulkImportButton} ({parsed.questions.length})
          </button>
        </div>
      </div>
    </Modal>
  );
};
