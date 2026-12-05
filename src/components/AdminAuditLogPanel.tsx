import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type { AdminAuditLogEntry, AdminAuditOutcome } from '../types/quiz';
import { quizService } from '../services/quizService';
import { exportAuditLogsCsv } from '../lib/adminAudit';
import { formatDateTime } from '../lib/format';
import { BrandLoader } from './BrandLoader';

type AuditFilter = 'all' | 'auth' | 'failed' | 'actions';

export const AdminAuditLogPanel: React.FC = () => {
  const { t, locale } = useI18n();
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);
  const [dbReady, setDbReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await quizService.listAdminAuditLogs(200);
      setLogs(res.logs);
      setDbReady(res.dbReady);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const formatActionLabel = (entry: AdminAuditLogEntry): string => {
    switch (entry.action) {
      case 'signin_success':
        return t.audit.actSigninSuccess;
      case 'signin_failed':
        return t.audit.actSigninFailed;
      case 'signin_denied':
        return t.audit.actSigninDenied;
      case 'signin_rate_limited':
        return t.audit.actSigninRateLimited;
      case 'signin_mfa_required':
        return t.audit.actSigninMfaRequired;
      case 'mfa_verified':
        return t.audit.actMfaVerified;
      case 'mfa_failed':
        return t.audit.actMfaFailed;
      case 'mfa_enrolled':
        return t.audit.actMfaEnrolled;
      case 'mfa_disabled':
        return t.audit.actMfaDisabled;
      case 'signout_local':
        return t.audit.actSignoutLocal;
      case 'signout_global':
        return t.audit.actSignoutGlobal;
      case 'signout_idle':
        return t.audit.actSignoutIdle;
      default:
        return entry.action.replace(/_/g, ' ');
    }
  };

  const outcomePill = (outcome: AdminAuditOutcome): { cls: string; label: string } => {
    switch (outcome) {
      case 'success':
        return { cls: 'bg-[#E5F2EC] text-[#1F6B48]', label: t.audit.outcomeSuccess };
      case 'failed':
        return { cls: 'bg-[#F8E8E8] text-[#9E2A2B]', label: t.audit.outcomeFailed };
      case 'blocked':
        return { cls: 'bg-[#F8E8E8] text-[#9E2A2B]', label: t.audit.outcomeBlocked };
      default:
        return { cls: 'bg-[#E7EEF6] text-[#1D3557]', label: t.audit.outcomeInfo };
    }
  };

  const summary = useMemo(() => {
    const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
    const recent24 = logs.filter((l) => Date.parse(l.created_at) >= cutoff24h);
    const failedTotal = logs.filter((l) => l.outcome === 'failed' || l.outcome === 'blocked').length;
    const signinsOk = logs.filter(
      (l) => l.action === 'signin_success' || l.action === 'mfa_verified'
    ).length;
    const adminActions = logs.filter((l) => l.category !== 'auth').length;
    return {
      recent24Count: recent24.length,
      failedTotal,
      signinsOk,
      adminActions,
    };
  }, [logs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((item) => {
      if (filter === 'auth' && item.category !== 'auth') return false;
      if (filter === 'failed' && item.outcome !== 'failed' && item.outcome !== 'blocked') {
        return false;
      }
      if (filter === 'actions' && item.category === 'auth') return false;
      if (q) {
        const hay = [
          item.actor_email ?? '',
          item.action,
          item.category,
          item.target_label ?? '',
          item.reason ?? '',
          item.ip_address ?? '',
          item.user_agent ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, filter, query]);

  return (
    <section className="sheet rounded-2xl p-5 sm:p-7 space-y-5">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-academic text-xl sm:text-2xl font-semibold text-[#181A1F]">
              {t.audit.title}
            </h2>
            {dbReady && (
              <span className="px-2.5 py-0.5 rounded-md bg-[#E5F2EC] text-[#1F6B48] font-mono-tabular text-[11px] font-semibold">
                {t.audit.dbReadyBadge}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl leading-relaxed">
            {t.audit.lead}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportAuditLogsCsv(filtered)}
            className="btn-secondary text-xs py-2 px-3.5"
          >
            {t.audit.exportCsvBtn}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="btn-secondary text-xs py-2 px-3.5"
          >
            {t.adminPro.refreshBtn}
          </button>
        </div>
      </div>

      {!dbReady && (
        <div className="rounded-xl bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs sm:text-sm leading-relaxed">
          {t.audit.localOnlyBanner}
        </div>
      )}

      {/* 4 Audit KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#F2F0EA] p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.audit.kpiTotal24h}
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[#1D3557]">
            {summary.recent24Count}
          </div>
        </div>
        <div
          className={`rounded-xl p-4 space-y-1 ${
            summary.failedTotal > 0 ? 'bg-[#F8E8E8]' : 'bg-[#F2F0EA]'
          }`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.audit.kpiFailed24h}
          </div>
          <div
            className={`font-mono-tabular text-2xl font-bold ${
              summary.failedTotal > 0 ? 'text-[#9E2A2B]' : 'text-[#181A1F]'
            }`}
          >
            {summary.failedTotal}
          </div>
        </div>
        <div className="rounded-xl bg-[#F2F0EA] p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.audit.kpiSigninsOk}
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[#1F6B48]">
            {summary.signinsOk}
          </div>
        </div>
        <div className="rounded-xl bg-[#F2F0EA] p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
            {t.audit.kpiActionsCount}
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[#181A1F]">
            {summary.adminActions}
          </div>
        </div>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: t.audit.filterAll },
              { id: 'auth', label: t.audit.filterAuth },
              { id: 'failed', label: t.audit.filterFailed },
              { id: 'actions', label: t.audit.filterActions },
            ] as Array<{ id: AuditFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                filter === f.id
                  ? 'bg-[#1D3557] text-[#FFFFFF]'
                  : 'bg-[#EFEDE6] text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.audit.searchPlaceholder}
          className="field-input py-2 px-3.5 text-xs sm:text-sm sm:w-72"
        />
      </div>

      {/* Audit Entries List */}
      {loading ? (
        <div className="py-10">
          <BrandLoader size="sm" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl bg-[#F2F0EA] py-8 px-4 text-center text-sm text-[#767D8A]">
          {t.audit.empty}
        </div>
      ) : (
        <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
          {filtered.map((entry) => {
            const pill = outcomePill(entry.outcome);
            const isOpen = expandedId === entry.id;
            const detailEntries = Object.entries(entry.details ?? {}).filter(
              ([, v]) => v !== null && v !== undefined && v !== ''
            );

            return (
              <div key={entry.id} className="rounded-xl bg-[#F2F0EA] p-3.5 sm:p-4 space-y-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : entry.id)}
                  className="w-full text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer bg-transparent p-0"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${pill.cls}`}>
                        {pill.label}
                      </span>
                      <span className="font-mono-tabular text-[10.5px] font-bold uppercase px-2 py-0.5 rounded bg-[#FFFFFF] text-[#4E5563]">
                        {entry.category}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-[#181A1F]">
                        {formatActionLabel(entry)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#4E5563]">
                      {entry.actor_email && (
                        <span className="font-mono-tabular font-medium text-[#1D3557]">
                          {entry.actor_email}
                        </span>
                      )}
                      {entry.target_label && <span>{entry.target_label}</span>}
                      {entry.reason && (
                        <span className="font-mono-tabular text-[#9E2A2B]">
                          {t.audit.reasonLabel}: {entry.reason}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-left sm:text-right shrink-0 space-y-0.5">
                    <div className="font-mono-tabular text-[11px] font-semibold text-[#181A1F]">
                      {formatDateTime(entry.created_at, locale)}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#767D8A]">
                      {entry.ip_address ? `${entry.ip_address} · ` : ''}
                      {entry.user_agent ?? ''}
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="rounded-lg bg-[#FFFFFF] p-3 text-xs font-mono-tabular text-[#4E5563] space-y-1.5">
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <span>action: {entry.action}</span>
                      {entry.ip_address && (
                        <span>
                          {t.audit.ipLabel}: {entry.ip_address}
                        </span>
                      )}
                      {entry.user_agent && (
                        <span>
                          {t.audit.deviceLabel}: {entry.user_agent}
                        </span>
                      )}
                      {entry.target_id && <span>target_id: {entry.target_id}</span>}
                    </div>
                    {detailEntries.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {detailEntries.map(([k, v]) => (
                          <span
                            key={k}
                            className="px-2 py-0.5 rounded bg-[#EFEDE6] text-[#181A1F] text-[11px]"
                          >
                            {k}: {String(v)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
