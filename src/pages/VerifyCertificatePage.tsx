import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { VerifyCertificateResult } from '../types/quiz';
import { quizService } from '../services/quizService';
import { normalizeCertificateSerial } from '../lib/certificateVerify';
import { formatDateTime } from '../lib/format';
import { BrandLoader } from '../components/BrandLoader';

interface VerifyCertificatePageProps {
  initialSerial?: string | null;
  onBackHome: () => void;
}

export const VerifyCertificatePage: React.FC<VerifyCertificatePageProps> = ({
  initialSerial,
  onBackHome,
}) => {
  const { t, locale, errorText } = useI18n();
  const [querySerial, setQuerySerial] = useState<string>(() =>
    initialSerial ? normalizeCertificateSerial(initialSerial) : ''
  );
  const [activeSerial, setActiveSerial] = useState<string>(() =>
    initialSerial ? normalizeCertificateSerial(initialSerial) : ''
  );
  const [loading, setLoading] = useState<boolean>(Boolean(initialSerial));
  const [result, setResult] = useState<VerifyCertificateResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runLookup = useCallback(
    async (rawSerial: string) => {
      const clean = normalizeCertificateSerial(rawSerial);
      setActiveSerial(clean);
      if (!clean) {
        setResult(null);
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await quizService.verifyCertificate(clean);
        setResult(res);
      } catch (err) {
        setError(errorText(err));
        setResult(null);
      } finally {
        setLoading(false);
      }
    },
    [errorText]
  );

  useEffect(() => {
    const clean = initialSerial ? normalizeCertificateSerial(initialSerial) : '';
    setQuerySerial(clean);
    if (clean) {
      void runLookup(clean);
    } else {
      setActiveSerial('');
      setResult(null);
      setLoading(false);
    }
  }, [initialSerial, runLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeCertificateSerial(querySerial);
    if (!clean) return;
    const nextPath = `/verify/${encodeURIComponent(clean)}`;
    if (window.location.pathname !== nextPath) {
      window.history.replaceState({}, '', nextPath);
    }
    void runLookup(clean);
  };

  const cert = result?.found ? result.certificate : null;
  const isRevoked = cert?.status === 'revoked';

  const templateLabel = (tpl: string) => {
    if (tpl === 'arena') return t.certificates.tplArena;
    if (tpl === 'swiss') return t.certificates.tplSwiss;
    return t.certificates.tplAcademic;
  };

  return (
    <main className="w-full max-w-3xl mx-auto px-4 sm:px-6 pb-20 space-y-6">
      {/* Header & Manual Lookup Form */}
      <section className="sheet rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[#767D8A]">
            {t.certificates.verifyEyebrow}
          </div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.certificates.verifyPageTitle}
          </h1>
          <p className="text-sm text-[#4E5563] leading-relaxed">
            {t.certificates.verifyPageLead}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={querySerial}
            onChange={(e) => setQuerySerial(e.target.value.toUpperCase())}
            placeholder="CSPU-2026-0482"
            aria-label={t.certificates.fieldSerial}
            className="field-input font-mono-tabular uppercase text-sm flex-1"
          />
          <button
            type="submit"
            disabled={loading || !querySerial.trim()}
            className="btn-primary text-sm py-2.5 px-5 shrink-0"
          >
            {loading ? t.app.loading : t.certificates.verifySubmitBtn}
          </button>
        </form>
      </section>

      {error && (
        <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-5 py-4 text-sm">
          {error}
        </div>
      )}

      {loading && (
        <div className="sheet rounded-2xl p-12">
          <BrandLoader size="sm" />
        </div>
      )}

      {!loading && activeSerial && result && !result.found && (
        <section className="sheet rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3.5">
            <span className="w-11 h-11 rounded-xl bg-[#F7EFE1] text-[#9A6316] inline-flex items-center justify-center shrink-0">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v4" />
                <path d="M12 16h.01" />
              </svg>
            </span>
            <div className="space-y-1">
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F7EFE1] text-[#9A6316]">
                {t.certificates.verifyNotFoundBadge}
              </span>
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.certificates.verifyNotFoundTitle}
              </h2>
              <p className="text-sm text-[#4E5563] leading-relaxed">
                {t.certificates.verifyNotFoundDesc.replace('{serial}', activeSerial)}
              </p>
            </div>
          </div>
        </section>
      )}

      {!loading && cert && (
        <section className="sheet rounded-2xl overflow-hidden">
          {/* Official Status Banner */}
          <div
            className={`px-6 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-3 ${
              isRevoked ? 'bg-[#F8E8E8] text-[#9E2A2B]' : 'bg-[#E5F2EC] text-[#1F6B48]'
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 ${
                  isRevoked ? 'bg-[#9E2A2B] text-[#FFFFFF]' : 'bg-[#1F6B48] text-[#FFFFFF]'
                }`}
              >
                {isRevoked ? (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="m15 9-6 6" />
                    <path d="m9 9 6 6" />
                  </svg>
                ) : (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 2 4 5v6c0 5 3.5 9.4 8 11 4.5-1.6 8-6 8-11V5l-8-3Z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                )}
              </span>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider">
                  {isRevoked
                    ? t.certificates.verifyRevokedBadge
                    : t.certificates.verifyValidBadge}
                </div>
                <div className="text-xs opacity-85 mt-0.5">
                  {isRevoked
                    ? t.certificates.verifyRevokedLead
                    : t.certificates.verifyValidLead}
                </div>
              </div>
            </div>

            <span className="font-mono-tabular text-xs font-bold px-3 py-1.5 rounded-lg bg-[#FFFFFF]/80 text-[#181A1F]">
              {cert.serial}
            </span>
          </div>

          {/* Official Certificate Details Body */}
          <div className="p-6 sm:p-8 space-y-6">
            {isRevoked && (cert.revoked_reason || cert.revoked_at) && (
              <div className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-xs sm:text-sm space-y-1">
                {cert.revoked_reason && (
                  <div>
                    <span className="font-semibold">{t.certificates.verifyRevokedReason}:</span>{' '}
                    {cert.revoked_reason}
                  </div>
                )}
                {cert.revoked_at && (
                  <div className="font-mono-tabular text-xs opacity-85">
                    {formatDateTime(cert.revoked_at, locale)}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                {t.certificates.fieldName}
              </div>
              <h2 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F] leading-snug">
                {cert.recipient_name}
              </h2>
              <div className="text-xs font-medium text-[#1D3557] pt-0.5">
                {templateLabel(cert.template)}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="surface-subtle rounded-xl p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                  {t.certificates.fieldSubject}
                </div>
                <div className="text-sm font-semibold text-[#181A1F] leading-snug">
                  {cert.subject || '—'}
                </div>
              </div>

              <div className="surface-subtle rounded-xl p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                  {t.certificates.fieldGroup}
                </div>
                <div className="font-mono-tabular text-sm font-semibold text-[#181A1F]">
                  {cert.group_name || '—'}
                </div>
              </div>

              <div className="surface-subtle rounded-xl p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                  {t.certificates.fieldScore}
                </div>
                <div className="font-mono-tabular text-sm font-semibold text-[#1D3557]">
                  {cert.score || '—'}
                </div>
              </div>

              <div className="surface-subtle rounded-xl p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767D8A]">
                  {t.certificates.fieldGrade}
                </div>
                <div className="text-sm font-semibold text-[#181A1F]">
                  {cert.template === 'arena' ? `#${cert.place} · ` : ''}
                  {cert.grade || '—'}
                </div>
              </div>
            </div>

            {(cert.sig1_name || cert.sig2_name) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {cert.sig1_name && (
                  <div className="surface-subtle rounded-xl p-4 space-y-0.5">
                    <div className="text-[11px] text-[#767D8A]">{cert.sig1_role}</div>
                    <div className="text-sm font-semibold text-[#181A1F]">{cert.sig1_name}</div>
                  </div>
                )}
                {cert.sig2_name && (
                  <div className="surface-subtle rounded-xl p-4 space-y-0.5">
                    <div className="text-[11px] text-[#767D8A]">{cert.sig2_role}</div>
                    <div className="text-sm font-semibold text-[#181A1F]">{cert.sig2_name}</div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[#767D8A]">
              <span>
                {t.certificates.fieldDate}:{' '}
                <strong className="font-mono-tabular text-[#181A1F]">
                  {cert.issue_date || '—'}
                </strong>
              </span>
              <span>
                {t.certificates.verifyRegisteredAt}:{' '}
                <strong className="font-mono-tabular text-[#181A1F]">
                  {formatDateTime(cert.created_at, locale)}
                </strong>
              </span>
            </div>
          </div>
        </section>
      )}

      <div className="flex justify-center">
        <button type="button" onClick={onBackHome} className="btn-secondary text-sm">
          {t.app.back} · CSPU Finals
        </button>
      </div>
    </main>
  );
};
