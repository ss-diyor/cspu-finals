import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type { Group } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDateTime } from '../../lib/format';
import { Modal } from '../../components/Modal';
import { BrandLoader } from '../../components/BrandLoader';

interface GroupsTabProps {
  onSelectGroup: (group: Group) => void;
}

export const GroupsTab: React.FC<GroupsTabProps> = ({ onSelectGroup }) => {
  const { t, locale, errorText } = useI18n();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setGroups(await quizService.listGroups());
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
    if (!name.trim() || !code.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await quizService.createGroup({ name, code, subject, description });
      setModalOpen(false);
      setName('');
      setCode('');
      setSubject('');
      setDescription('');
      onSelectGroup(created);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (group: Group) => {
    if (!window.confirm(`${t.app.confirmDelete}\n${group.name} (${group.code})`)) return;
    try {
      await quizService.deleteGroup(group.id);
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
            {t.admin.groupsTitle}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1 max-w-2xl">{t.admin.groupsLead}</p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="btn-primary">
          {t.admin.newGroup}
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
      ) : groups.length === 0 ? (
        <div className="sheet rounded-lg p-12 text-center space-y-4">
          <p className="text-sm text-[#4E5563]">{t.app.noData}</p>
          <button type="button" onClick={() => setModalOpen(true)} className="btn-primary text-sm">
            {t.admin.newGroup}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {groups.map((grp) => (
            <div key={grp.id} className="sheet rounded-lg p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded bg-[#E7EEF6] text-[#1D3557]">
                    {grp.code}
                  </span>
                  <span className="text-xs text-[#767D8A]">
                    {formatDateTime(grp.created_at, locale)}
                  </span>
                </div>
                <h2 className="font-academic text-xl font-semibold text-[#181A1F]">{grp.name}</h2>
                {grp.subject && (
                  <div className="text-xs font-medium text-[#4E5563] mt-1">{grp.subject}</div>
                )}
                {grp.description && (
                  <p className="text-sm text-[#4E5563] leading-relaxed mt-2.5">{grp.description}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onSelectGroup(grp)}
                  className="btn-primary text-sm py-2 px-4"
                >
                  {t.admin.manageGroup}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(grp)}
                  className="btn-ghost text-xs text-[#9E2A2B] hover:bg-[#F8E8E8] hover:text-[#9E2A2B]"
                >
                  {t.app.delete}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.admin.newGroup}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.admin.groupName}
              </label>
              <input
                type="text"
                required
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
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="field-input resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              {t.app.cancel}
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? t.app.saving : t.app.create}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
