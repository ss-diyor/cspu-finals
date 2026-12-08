import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { Group } from '../types/quiz';
import { Modal } from './Modal';
import { ToggleSwitch } from './ToggleSwitch';

export interface GroupFormValues {
  name: string;
  code: string;
  subject: string;
  description: string;
  is_archived: boolean;
}

interface GroupFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialGroup?: Group | null;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: GroupFormValues) => Promise<void> | void;
}

export const GroupFormModal: React.FC<GroupFormModalProps> = ({
  open,
  mode,
  initialGroup = null,
  saving = false,
  error = null,
  onClose,
  onSubmit,
}) => {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isArchived, setIsArchived] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialGroup) {
      setName(initialGroup.name);
      setCode(initialGroup.code);
      setSubject(initialGroup.subject);
      setDescription(initialGroup.description);
      setIsArchived(Boolean(initialGroup.is_archived));
    } else {
      setName('');
      setCode('');
      setSubject('');
      setDescription('');
      setIsArchived(false);
    }
  }, [open, mode, initialGroup]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    await onSubmit({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      subject: subject.trim(),
      description: description.trim(),
      is_archived: isArchived,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'edit' ? t.admin.editGroupTitle : t.admin.newGroup}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-lg bg-[#F8E8E8] text-[#9E2A2B] px-3.5 py-2.5 text-xs sm:text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.groupName}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Pedagogy 301 — Final Seminar"
              className="field-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
              {t.admin.groupCode}
            </label>
            <input
              type="text"
              required
              maxLength={40}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="PED-301"
              className="field-input font-mono-tabular uppercase"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
            {t.admin.groupSubject}
          </label>
          <input
            type="text"
            maxLength={120}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="field-input"
          />
        </div>

        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
            {t.admin.groupDescription}
          </label>
          <textarea
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="field-input resize-y"
          />
        </div>

        {mode === 'edit' && (
          <div className="surface-subtle rounded-xl px-4 py-3">
            <ToggleSwitch
              checked={isArchived}
              disabled={saving}
              onChange={setIsArchived}
              label={t.admin.groupArchiveToggleLabel}
              description={t.admin.groupArchiveToggleDesc}
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
            {t.app.cancel}
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim() || !code.trim()}
            className="btn-primary"
          >
            {saving ? t.app.saving : mode === 'edit' ? t.app.save : t.app.create}
          </button>
        </div>
      </form>
    </Modal>
  );
};
