import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { Group, QuizSession } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { formatDateTime } from '../../lib/format';
import { Modal } from '../../components/Modal';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';

interface GroupsTabProps {
  onSelectGroup: (group: Group) => void;
}

export const GroupsTab: React.FC<GroupsTabProps> = ({ onSelectGroup }) => {
  const { t, locale, errorText } = useI18n();
  const [groups, setGroups] = useState<Group[]>([]);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [listFilter, setListFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [listQuery, setListQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [gList, sList] = await Promise.all([
        quizService.listGroups(),
        quizService.listSessions().catch(() => [] as QuizSession[]),
      ]);
      setGroups(gList);
      setSessions(sList);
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

  const sessionStatsByGroup = useMemo(() => {
    const map = new Map<string, { total: number; active: number }>();
    for (const s of sessions) {
      const curr = map.get(s.group_id) ?? { total: 0, active: 0 };
      curr.total += 1;
      if (s.status !== 'finished') curr.active += 1;
      map.set(s.group_id, curr);
    }
    return map;
  }, [sessions]);

  const activeGroupsCount = useMemo(
    () => groups.filter((g) => !g.is_archived).length,
    [groups]
  );
  const archivedGroupsCount = groups.length - activeGroupsCount;

  const filteredGroups = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (listFilter === 'active' && g.is_archived) return false;
      if (listFilter === 'archived' && !g.is_archived) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.code.toLowerCase().includes(q) ||
        g.subject.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q)
      );
    });
  }, [groups, listFilter, listQuery]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyCode = (grp: Group) => {
    void navigator.clipboard?.writeText(grp.code);
    setCopiedCodeId(grp.id);
    window.setTimeout(() => setCopiedCodeId((curr) => (curr === grp.id ? null : curr)), 1600);
  };

  const handleToggleArchive = async (grp: Group) => {
    setArchivingId(grp.id);
    setError(null);
    try {
      const updated = await quizService.updateGroup(grp.id, { is_archived: !grp.is_archived });
      setGroups((prev) => prev.map((item) => (item.id === grp.id ? updated : item)));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setArchivingId(null);
    }
  };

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
        <div className="space-y-4">
          {/* Compact Filter + Search Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <LiquidSegmentedControl
              value={listFilter}
              onChange={setListFilter}
              options={[
                { value: 'all', label: `${t.app.all} (${groups.length})` },
                { value: 'active', label: `${t.app.active} (${activeGroupsCount})` },
                {
                  value: 'archived',
                  label: `${t.admin.groupsFilterArchived} (${archivedGroupsCount})`,
                },
              ]}
              className="inline-flex gap-1"
              itemClassName="px-3 py-1.5 text-xs font-semibold"
            />

            <div className="w-full sm:w-64">
              <input
                type="search"
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder={t.admin.groupsSearchPlaceholder}
                className="field-input text-xs sm:text-sm py-2"
              />
            </div>
          </div>

          {filteredGroups.length === 0 ? (
            <div className="sheet rounded-xl p-8 text-center text-sm text-[#767D8A]">
              {t.admin.groupsEmptyFilter}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 items-start gap-3.5">
              {filteredGroups.map((grp) => {
                const isExpanded = expandedIds.has(grp.id);
                const stats = sessionStatsByGroup.get(grp.id) ?? { total: 0, active: 0 };

                return (
                  <div
                    key={grp.id}
                    className="sheet rounded-xl p-4 flex flex-col transition-shadow"
                  >
                    {/* Compact Header Row: Group Code + Status + Chevron */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular font-bold text-xs px-2 py-0.5 rounded bg-[#E7EEF6] text-[#1D3557]">
                          {grp.code}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded font-medium ${
                            grp.is_archived
                              ? 'bg-[#EFEDE6] text-[#767D8A]'
                              : 'bg-[#E5F2EC] text-[#1F6B48]'
                          }`}
                        >
                          {!grp.is_archived && (
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-[#1F6B48]"
                            />
                          )}
                          <span>{grp.is_archived ? t.admin.groupArchivedBadge : t.app.active}</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={t.admin.groupDetailsToggle}
                        title={t.admin.groupDetailsToggle}
                        onClick={() => toggleExpanded(grp.id)}
                        className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          isExpanded
                            ? 'bg-[#E7EEF6] text-[#1D3557]'
                            : 'bg-[#F2F0EA] text-[#4E5563] hover:bg-[#E5E2D9] hover:text-[#181A1F]'
                        }`}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className={`w-4 h-4 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                    </div>

                    {/* Compact Group Title */}
                    <h2
                      title={grp.name}
                      className="font-academic text-base sm:text-[17px] font-semibold text-[#181A1F] leading-snug truncate mt-2.5"
                    >
                      {grp.name}
                    </h2>

                    {/* Compact Primary Actions */}
                    <div className="flex items-center justify-between gap-2 mt-3">
                      <button
                        type="button"
                        onClick={() => onSelectGroup(grp)}
                        className="btn-primary text-xs py-1.5 px-3.5"
                      >
                        {t.admin.manageGroup}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDelete(grp)}
                        title={t.app.delete}
                        aria-label={t.app.delete}
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 text-[#767D8A] hover:text-[#9E2A2B] hover:bg-[#F8E8E8] cursor-pointer transition-colors"
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M3 6h18" />
                          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        </svg>
                      </button>
                    </div>

                    {/* Smooth Expandable Details Accordion Drawer */}
                    <div
                      className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
                        isExpanded
                          ? 'grid-rows-[1fr] opacity-100 mt-3.5'
                          : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                      }`}
                    >
                      <div className="overflow-hidden">
                        <div className="surface-inset rounded-lg p-3 space-y-2.5 text-xs">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-[#FFFFFF] rounded-md px-2.5 py-1.5">
                              <div className="text-[10px] text-[#767D8A] uppercase tracking-wider">
                                {t.admin.groupDetailSessions}
                              </div>
                              <div className="font-mono-tabular font-semibold text-[#181A1F] mt-0.5">
                                {stats.total}
                              </div>
                            </div>
                            <div className="bg-[#FFFFFF] rounded-md px-2.5 py-1.5">
                              <div className="text-[10px] text-[#767D8A] uppercase tracking-wider">
                                {t.admin.groupDetailActiveSessions}
                              </div>
                              <div className="font-mono-tabular font-semibold text-[#1F6B48] mt-0.5">
                                {stats.active}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1 text-[11.5px] text-[#4E5563] pt-0.5">
                            {grp.subject && (
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-[#767D8A] shrink-0">
                                  {t.admin.groupSubject}:
                                </span>
                                <span className="font-medium text-[#181A1F] text-right">
                                  {grp.subject}
                                </span>
                              </div>
                            )}
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[#767D8A] shrink-0">
                                {t.admin.groupDetailCreated}:
                              </span>
                              <span className="font-mono-tabular text-[#4E5563] text-right">
                                {formatDateTime(grp.created_at, locale)}
                              </span>
                            </div>
                            {grp.description && (
                              <p className="text-[11.5px] text-[#4E5563] leading-relaxed pt-1">
                                {grp.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E2D9]">
                            <button
                              type="button"
                              onClick={() => handleCopyCode(grp)}
                              className="btn-ghost text-xs py-1 px-2 text-[#1D3557]"
                            >
                              {copiedCodeId === grp.id ? t.app.copied : t.admin.groupCopyCodeBtn}
                            </button>
                            <button
                              type="button"
                              disabled={archivingId === grp.id}
                              onClick={() => void handleToggleArchive(grp)}
                              className="btn-ghost text-xs py-1 px-2 text-[#4E5563]"
                            >
                              {grp.is_archived
                                ? t.admin.groupUnarchiveBtn
                                : t.admin.groupArchiveBtn}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
