import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { AdminStudentProfileRow, Group } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { normalizeStudentCodeInput } from '../../lib/studentAuth';
import { formatDateTime } from '../../lib/format';
import { BrandLoader } from '../../components/BrandLoader';
import { LiquidSegmentedControl } from '../../components/LiquidSegmentedControl';

type SourceFilter = 'all' | 'self' | 'roster';

export const StudentsTab: React.FC = () => {
  const { t, locale, errorText } = useI18n();
  const [items, setItems] = useState<AdminStudentProfileRow[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [dbReady, setDbReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [query, setQuery] = useState('');

  // Create Form State
  const [createOpen, setCreateOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newGroupId, setNewGroupId] = useState('');
  const [newPin, setNewPin] = useState('');
  const [creating, setCreating] = useState(false);

  // Inline PIN Reset State
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');

  const showNotice = (msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4500);
  };

  const resolveErr = useCallback(
    (err: unknown): string => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('STUDENT_PROFILES_MIGRATION_REQUIRED')) {
        return t.studentProfile.errMigrationRequired;
      }
      if (msg.includes('INVALID_STUDENT_CODE')) return t.studentProfile.errInvalidCode;
      if (msg.includes('INVALID_STUDENT_PIN')) return t.studentProfile.errInvalidPin;
      if (msg.includes('INVALID_STUDENT_NAME')) return t.studentProfile.errInvalidName;
      if (msg.includes('STUDENT_CODE_TAKEN')) return t.studentProfile.errCodeTaken;
      return errorText(err);
    },
    [t, errorText]
  );

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [profRes, groupList] = await Promise.all([
          quizService.adminListStudentProfiles(),
          quizService.listGroups(),
        ]);
        setItems(profRes.items);
        setDbReady(profRes.dbReady);
        setGroups(groupList.filter((g) => !g.is_archived));
        setError(null);
      } catch (err) {
        setError(resolveErr(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [resolveErr]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const counts = useMemo(() => {
    const total = items.length;
    const selfCount = items.filter((x) => x.source === 'self').length;
    const rosterCount = items.filter((x) => x.source === 'roster').length;
    const activePinCount = items.filter((x) => x.has_pin && x.is_active).length;
    return { total, selfCount, rosterCount, activePinCount };
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((row) => {
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      if (groupFilter === 'none' && row.group_id !== null) return false;
      if (groupFilter !== 'all' && groupFilter !== 'none' && row.group_id !== groupFilter) {
        return false;
      }
      if (q) {
        const hay = `${row.student_code} ${row.full_name} ${row.group_name} ${row.group_code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, sourceFilter, groupFilter, query]);

  const handleSyncRoster = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await quizService.adminSyncRosterToStudentProfiles(
        groupFilter !== 'all' && groupFilter !== 'none' ? groupFilter : null
      );
      await load(true);
      showNotice(
        t.studentProfile.adminSyncNotice.replace('{count}', String(res.created_count))
      );
    } catch (err) {
      setError(resolveErr(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await quizService.adminCreateStudentProfile({
        studentCode: newCode,
        fullName: newName,
        groupId: newGroupId || null,
        pin: newPin.trim() || null,
      });
      setNewCode('');
      setNewName('');
      setNewGroupId('');
      setNewPin('');
      setCreateOpen(false);
      await load(true);
      showNotice(t.studentProfile.adminCreatedNotice);
    } catch (err) {
      setError(resolveErr(err));
    } finally {
      setCreating(false);
    }
  };

  const handlePromoteToRoster = async (row: AdminStudentProfileRow) => {
    setBusyId(row.id);
    setError(null);
    try {
      await quizService.adminUpdateStudentProfile(row.id, { source: 'roster' });
      await load(true);
      showNotice(t.studentProfile.adminVerifiedNotice);
    } catch (err) {
      setError(resolveErr(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (row: AdminStudentProfileRow) => {
    setBusyId(row.id);
    setError(null);
    try {
      await quizService.adminUpdateStudentProfile(row.id, { isActive: !row.is_active });
      await load(true);
    } catch (err) {
      setError(resolveErr(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignGroup = async (row: AdminStudentProfileRow, nextGroupId: string) => {
    setBusyId(row.id);
    setError(null);
    try {
      if (!nextGroupId) {
        await quizService.adminUpdateStudentProfile(row.id, { clearGroup: true });
      } else {
        await quizService.adminUpdateStudentProfile(row.id, { groupId: nextGroupId });
      }
      await load(true);
    } catch (err) {
      setError(resolveErr(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPinReset = async (studentId: string, clearOnly: boolean) => {
    setBusyId(studentId);
    setError(null);
    try {
      await quizService.adminResetStudentPin(studentId, clearOnly ? null : resetPinValue.trim());
      setResetTargetId(null);
      setResetPinValue('');
      await load(true);
      showNotice(
        clearOnly ? t.studentProfile.adminPinClearedNotice : t.studentProfile.adminPinSetNotice
      );
    } catch (err) {
      setError(resolveErr(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (row: AdminStudentProfileRow) => {
    if (!window.confirm(t.studentProfile.adminDeleteConfirm.replace('{name}', row.full_name))) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    try {
      await quizService.adminDeleteStudentProfile(row.id);
      await load(true);
    } catch (err) {
      setError(resolveErr(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="sheet rounded-2xl p-12">
        <BrandLoader size="md" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + KPI Summary */}
      <section className="sheet rounded-2xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
                {t.studentProfile.adminTitle}
              </h1>
              {dbReady && !quizService.isDemo && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E5F2EC] text-[#1F6B48]">
                  {t.practiceStats.dbSyncedBadge}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-3xl leading-relaxed">
              {t.studentProfile.adminLead}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void load(true)}
              className="btn-secondary min-h-[40px] text-xs sm:text-sm px-3.5"
            >
              {refreshing ? t.app.loading : t.adminPro.refreshBtn}
            </button>
            <button
              type="button"
              disabled={syncing || !dbReady}
              onClick={() => void handleSyncRoster()}
              className="btn-secondary min-h-[40px] text-xs sm:text-sm px-3.5"
            >
              {syncing ? t.app.loading : t.studentProfile.adminSyncRosterBtn}
            </button>
            <button
              type="button"
              disabled={!dbReady}
              onClick={() => setCreateOpen((prev) => !prev)}
              className="btn-primary min-h-[40px] text-xs sm:text-sm px-4"
            >
              {createOpen ? t.app.close : t.studentProfile.adminCreateBtn}
            </button>
          </div>
        </div>

        {!dbReady && !quizService.isDemo && (
          <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs leading-relaxed">
            {t.studentProfile.errMigrationRequired}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-xs font-medium">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-xl bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-xs font-medium">
            {notice}
          </div>
        )}

        {/* 4 KPI Summary Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">
              {t.studentProfile.adminKpiTotal}
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#181A1F] mt-1">
              {counts.total}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">
              {t.studentProfile.adminKpiSelf}
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#9A6316] mt-1">
              {counts.selfCount}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">
              {t.studentProfile.adminKpiRoster}
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#1F6B48] mt-1">
              {counts.rosterCount}
            </div>
          </div>

          <div className="surface-inset rounded-xl p-4">
            <div className="text-xs font-medium text-[#767D8A]">
              {t.studentProfile.adminKpiActivePin}
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#1D3557] mt-1">
              {counts.activePinCount}
            </div>
          </div>
        </div>

        {/* Inline Add Student Form */}
        {createOpen && (
          <form
            onSubmit={handleCreate}
            className="surface-subtle rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#4E5563]">
              {t.studentProfile.adminCreateBtn}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#767D8A] mb-1">
                  {t.studentProfile.codeLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={newCode}
                  onChange={(e) => setNewCode(normalizeStudentCodeInput(e.target.value))}
                  placeholder={t.studentProfile.codePlaceholder}
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#767D8A] mb-1">
                  {t.studentProfile.fullNameLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t.studentProfile.fullNamePlaceholder}
                  className="field-input bg-[#FFFFFF] text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#767D8A] mb-1">
                  {t.studentProfile.groupLabel}
                </label>
                <select
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(e.target.value)}
                  className="field-input bg-[#FFFFFF] text-sm cursor-pointer"
                >
                  <option value="">{t.studentProfile.groupOptionalPlaceholder}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#767D8A] mb-1">
                  {t.studentProfile.adminInitialPinLabel}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder={t.studentProfile.adminInitialPinPlaceholder}
                  className="field-input bg-[#FFFFFF] font-mono-tabular text-sm"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={creating || newCode.length < 3 || newName.trim().length < 2}
                className="btn-primary text-xs sm:text-sm py-2 px-4"
              >
                {creating ? t.app.saving : t.app.create}
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="btn-ghost text-xs"
              >
                {t.app.cancel}
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar: Source Segmented Control + Group + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
          <div className="overflow-x-auto no-scrollbar max-w-full pb-0.5 shrink-0">
            <LiquidSegmentedControl<SourceFilter>
              variant="accent"
              value={sourceFilter}
              onChange={setSourceFilter}
              className="inline-flex items-center gap-1"
              itemClassName="px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap"
              options={[
                { value: 'all', label: `${t.app.all} (${counts.total})` },
                { value: 'self', label: `${t.studentProfile.filterSelf} (${counts.selfCount})` },
                { value: 'roster', label: `${t.studentProfile.filterRoster} (${counts.rosterCount})` },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 md:justify-end">
            <div className="relative">
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="field-input text-xs sm:text-sm py-2 pr-8 w-auto min-w-[164px] cursor-pointer"
              >
                <option value="all">{t.studentProfile.filterAllGroups}</option>
                <option value="none">{t.studentProfile.filterNoGroup}</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.code})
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

            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.studentProfile.adminSearchPlaceholder}
              className="field-input text-xs sm:text-sm py-2 w-full sm:w-64"
            />
          </div>
        </div>
      </section>

      {/* Student Profiles List */}
      <section className="sheet rounded-2xl p-5 sm:p-7 space-y-3">
        {filtered.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.studentProfile.adminEmptyTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-lg mx-auto leading-relaxed">
              {t.studentProfile.adminEmptyDesc}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((row) => {
              const rowBusy = busyId === row.id;
              const isResetOpen = resetTargetId === row.id;

              return (
                <div
                  key={row.id}
                  className={`surface-subtle rounded-xl p-4 space-y-3 transition-opacity ${
                    !row.is_active ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#E7EEF6] text-[#1D3557]">
                          {row.student_code}
                        </span>
                        <span className="font-semibold text-sm sm:text-base text-[#181A1F]">
                          {row.full_name}
                        </span>
                        <span
                          className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full ${
                            row.source === 'self'
                              ? 'bg-[#F7EFE1] text-[#9A6316]'
                              : 'bg-[#E5F2EC] text-[#1F6B48]'
                          }`}
                        >
                          {row.source === 'self'
                            ? t.studentProfile.badgeSelf
                            : t.studentProfile.badgeRoster}
                        </span>
                        <span
                          className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${
                            !row.is_active
                              ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                              : row.has_pin
                                ? 'bg-[#E5F2EC] text-[#1F6B48]'
                                : 'bg-[#FFFFFF] text-[#767D8A]'
                          }`}
                        >
                          {!row.is_active
                            ? t.studentProfile.statusSuspendedTag
                            : row.has_pin
                              ? t.studentProfile.statusPinActive
                              : t.studentProfile.statusPinPending}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#767D8A]">
                        <span className="font-mono-tabular">
                          OTP: <strong className="text-[#181A1F]">{row.otp_count}</strong> ·{' '}
                          {t.studentProfile.tabPractice}:{' '}
                          <strong className="text-[#181A1F]">{row.practice_count}</strong> ·{' '}
                          Arena: <strong className="text-[#181A1F]">{row.live_count}</strong>
                        </span>
                        <span>
                          · {t.studentProfile.adminCreatedAt}: {formatDateTime(row.created_at, locale)}
                        </span>
                        {row.last_login_at && (
                          <span>
                            · {t.studentProfile.adminLastLogin}:{' '}
                            {formatDateTime(row.last_login_at, locale)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {/* Quick Group Reassignment */}
                      <select
                        disabled={rowBusy}
                        value={row.group_id ?? ''}
                        onChange={(e) => void handleAssignGroup(row, e.target.value)}
                        aria-label={t.studentProfile.groupLabel}
                        className="field-input bg-[#FFFFFF] text-xs py-1.5 px-2.5 w-auto max-w-[170px] cursor-pointer"
                      >
                        <option value="">{t.studentProfile.filterNoGroup}</option>
                        {groups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>

                      {row.source === 'self' && (
                        <button
                          type="button"
                          disabled={rowBusy}
                          onClick={() => void handlePromoteToRoster(row)}
                          className="btn-secondary text-xs py-1.5 px-2.5"
                        >
                          {t.studentProfile.adminVerifyBtn}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => {
                          setResetTargetId(isResetOpen ? null : row.id);
                          setResetPinValue('');
                        }}
                        className="btn-secondary text-xs py-1.5 px-2.5"
                      >
                        {t.studentProfile.adminResetPinBtn}
                      </button>

                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleToggleActive(row)}
                        className="btn-ghost text-xs py-1.5 px-2.5"
                      >
                        {row.is_active
                          ? t.studentProfile.adminSuspendBtn
                          : t.studentProfile.adminActivateBtn}
                      </button>

                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleDelete(row)}
                        className="btn-ghost text-xs py-1.5 px-2 text-[#9E2A2B] hover:bg-[#F8E8E8]"
                      >
                        {t.app.delete}
                      </button>
                    </div>
                  </div>

                  {/* Inline PIN Reset Controls */}
                  {isResetOpen && (
                    <div className="rounded-lg bg-[#FFFFFF] p-3 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={resetPinValue}
                        onChange={(e) =>
                          setResetPinValue(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))
                        }
                        placeholder={t.studentProfile.adminTempPinPlaceholder}
                        className="field-input font-mono-tabular text-xs py-1.5 w-44"
                      />
                      <button
                        type="button"
                        disabled={rowBusy || resetPinValue.length < 4}
                        onClick={() => void handleConfirmPinReset(row.id, false)}
                        className="btn-primary text-xs py-1.5 px-3"
                      >
                        {t.studentProfile.adminSetTempPinBtn}
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleConfirmPinReset(row.id, true)}
                        className="btn-secondary text-xs py-1.5 px-3"
                      >
                        {t.studentProfile.adminClearPinBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetTargetId(null)}
                        className="btn-ghost text-xs py-1.5 px-2"
                      >
                        {t.app.cancel}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
