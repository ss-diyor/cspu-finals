import React, { useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { BackupRestoreReport, FullBackupBundle } from '../types/quiz';
import { quizService } from '../services/quizService';
import { validateBackupBundle } from '../lib/backupAndRoster';
import { Modal } from './Modal';
import { ToggleSwitch } from './ToggleSwitch';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';

interface BackupRestoreModalProps {
  open: boolean;
  onClose: () => void;
  onRestored?: () => void;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  open,
  onClose,
  onRestored,
}) => {
  const { t, errorText } = useI18n();
  const [mode, setMode] = useState<'export' | 'restore'>('export');
  const [exporting, setExporting] = useState(false);
  const [lastExportSummary, setLastExportSummary] = useState<FullBackupBundle['summary'] | null>(
    null
  );

  // Restore state
  const [parsedBundle, setParsedBundle] = useState<FullBackupBundle | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [skipExisting, setSkipExisting] = useState<boolean>(true);
  const [restoring, setRestoring] = useState(false);
  const [restoreReport, setRestoreReport] = useState<BackupRestoreReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportFull = async () => {
    setExporting(true);
    setError(null);
    try {
      const bundle = await quizService.exportFullBackup();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cspu-finals-full-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setLastExportSummary(bundle.summary);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    setRestoreReport(null);
    setParsedBundle(null);
    if (!file) {
      setSelectedFileName('');
      return;
    }
    setSelectedFileName(file.name);
    try {
      const text = await file.text();
      const json = JSON.parse(text) as unknown;
      const check = validateBackupBundle(json);
      if (!check.ok) {
        setError(
          check.error === 'INVALID_PLATFORM'
            ? t.backup.errInvalidPlatform
            : t.backup.errInvalidJson
        );
        return;
      }
      setParsedBundle(check.bundle);
    } catch {
      setError(t.backup.errInvalidJson);
    }
  };

  const handleRunRestore = async () => {
    if (!parsedBundle) return;
    setRestoring(true);
    setError(null);
    try {
      const report = await quizService.restoreFullBackup(parsedBundle, { skipExisting });
      setRestoreReport(report);
      onRestored?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t.backup.modalTitle}>
      <div className="space-y-5">
        <LiquidSegmentedControl
          value={mode}
          onChange={(next) => {
            setMode(next);
            setError(null);
          }}
          options={[
            { value: 'export', label: t.backup.tabExport },
            { value: 'restore', label: t.backup.tabRestore },
          ]}
          className="w-full grid grid-cols-2 gap-1"
          itemClassName="py-2 text-sm font-semibold"
        />

        {error && (
          <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {mode === 'export' ? (
          <div className="space-y-4">
            <p className="text-sm text-[#4E5563] leading-relaxed">{t.backup.exportDesc}</p>

            <div className="surface-inset rounded-lg p-4 space-y-1.5 text-xs sm:text-sm text-[#4E5563]">
              <div className="font-semibold text-[#181A1F] mb-1">{t.backup.includedHeading}</div>
              <div>· {t.backup.incQuizzesQuestions}</div>
              <div>· {t.backup.incGroupsRoster}</div>
              <div>· {t.backup.incRemindersBanner}</div>
              <div>· {t.backup.incSessionsMeta}</div>
            </div>

            {lastExportSummary && (
              <div className="rounded-lg bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-xs sm:text-sm space-y-1">
                <div className="font-semibold">{t.backup.exportDoneTitle}</div>
                <div className="font-mono-tabular">
                  {t.backup.summaryLine
                    .replace('{groups}', String(lastExportSummary.groups))
                    .replace('{roster}', String(lastExportSummary.roster_students))
                    .replace('{quizzes}', String(lastExportSummary.quizzes))
                    .replace('{questions}', String(lastExportSummary.questions))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button type="button" onClick={onClose} className="btn-secondary text-sm">
                {t.app.close}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportFull()}
                className="btn-primary text-sm"
              >
                {exporting ? t.backup.exportingBtn : t.backup.downloadBtn}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-[#4E5563] leading-relaxed">{t.backup.restoreDesc}</p>

            <div className="surface-inset rounded-lg p-4 space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs sm:text-sm text-[#4E5563] truncate">
                  {selectedFileName || t.backup.noFileChosen}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-secondary text-xs sm:text-sm"
                >
                  {t.backup.chooseFileBtn}
                </button>
              </div>
            </div>

            {parsedBundle && (
              <div className="rounded-lg bg-[#E7EEF6] p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#1D3557]">
                  {t.backup.previewHeading}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="bg-[#FFFFFF] rounded-md p-2.5">
                    <div className="font-mono-tabular text-lg font-bold text-[#181A1F]">
                      {parsedBundle.summary.groups}
                    </div>
                    <div className="text-[11px] text-[#4E5563]">{t.adminPro.kpiGroups}</div>
                  </div>
                  <div className="bg-[#FFFFFF] rounded-md p-2.5">
                    <div className="font-mono-tabular text-lg font-bold text-[#181A1F]">
                      {parsedBundle.summary.roster_students}
                    </div>
                    <div className="text-[11px] text-[#4E5563]">{t.backup.statRoster}</div>
                  </div>
                  <div className="bg-[#FFFFFF] rounded-md p-2.5">
                    <div className="font-mono-tabular text-lg font-bold text-[#1D3557]">
                      {parsedBundle.summary.quizzes}
                    </div>
                    <div className="text-[11px] text-[#4E5563]">{t.adminPro.kpiQuizzes}</div>
                  </div>
                  <div className="bg-[#FFFFFF] rounded-md p-2.5">
                    <div className="font-mono-tabular text-lg font-bold text-[#1F6B48]">
                      {parsedBundle.summary.questions}
                    </div>
                    <div className="text-[11px] text-[#4E5563]">{t.adminPro.kpiQuestions}</div>
                  </div>
                </div>

                <ToggleSwitch
                  checked={skipExisting}
                  onChange={setSkipExisting}
                  label={t.backup.skipExistingLabel}
                  description={t.backup.skipExistingDesc}
                />
              </div>
            )}

            {restoreReport && (
              <div className="rounded-lg bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-xs sm:text-sm space-y-1">
                <div className="font-semibold">{t.backup.restoreSuccessTitle}</div>
                <div className="font-mono-tabular">
                  {t.backup.restoreReportLine
                    .replace('{groups}', String(restoreReport.groupsCreated))
                    .replace('{roster}', String(restoreReport.rosterAdded))
                    .replace('{quizzes}', String(restoreReport.quizzesCreated))
                    .replace('{questions}', String(restoreReport.questionsAdded))
                    .replace('{skipped}', String(restoreReport.groupsSkipped + restoreReport.quizzesSkipped))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button type="button" onClick={onClose} className="btn-secondary text-sm">
                {t.app.close}
              </button>
              <button
                type="button"
                disabled={restoring || !parsedBundle}
                onClick={() => void handleRunRestore()}
                className="btn-primary text-sm"
              >
                {restoring ? t.backup.restoringBtn : t.backup.runRestoreBtn}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
