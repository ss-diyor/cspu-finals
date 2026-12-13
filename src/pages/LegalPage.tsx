import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { LiquidSegmentedControl } from '../components/LiquidSegmentedControl';
import { getLegalDocument, LEGAL_META, type LegalDocKind } from '../lib/legalContent';

interface LegalPageProps {
  doc: LegalDocKind;
  onSwitchDoc: (next: LegalDocKind) => void;
  onOpenContact: () => void;
  onBackHome: () => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({
  doc,
  onSwitchDoc,
  onOpenContact,
  onBackHome,
}) => {
  const { locale, t } = useI18n();
  const data = getLegalDocument(doc, locale);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = data.pageTitle;
    return () => {
      document.title = prevTitle;
    };
  }, [data.pageTitle]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [doc]);

  const handleCopyEmail = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(LEGAL_META.email).catch(() => {});
    }
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1800);
  };

  const scrollToSection = (sectionId: string) => {
    const target = document.getElementById(`legal-sec-${sectionId}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <main className="w-full max-w-[1280px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-3 sm:pt-5 pb-16 space-y-6">
      {/* Top Action & Document Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="btn-secondary rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="w-4 h-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M19 12H5" />
            <path d="M12 19l-7-7 7-7" />
          </svg>
          <span>{data.backHomeBtn}</span>
        </button>

        <LiquidSegmentedControl<LegalDocKind>
          ariaLabel="Legal document"
          variant="accent"
          value={doc}
          onChange={onSwitchDoc}
          options={[
            { value: 'privacy', label: data.switchPrivacyLabel },
            { value: 'terms', label: data.switchTermsLabel },
          ]}
        />
      </div>

      {/* Editorial Masthead */}
      <section className="sheet rounded-3xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        <div className="lg:col-span-7 space-y-3.5">
          <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#1D3557]">
            {data.eyebrow}
          </div>
          <h1 className="font-academic text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-[#181A1F]">
            {data.title}
          </h1>
          <p className="text-sm sm:text-base text-[#4E5563] leading-relaxed max-w-2xl">
            {data.lead}
          </p>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-[#EFEDE6] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] text-xs">
            <span className="text-[#767D8A] font-semibold shrink-0">{data.domainLabel}</span>
            <span className="font-mono-tabular font-bold text-[#181A1F] truncate">
              {LEGAL_META.domain}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] text-xs">
            <span className="text-[#767D8A] font-semibold shrink-0">{data.operatorLabel}</span>
            <span className="font-semibold text-[#181A1F] truncate">{LEGAL_META.operatorName}</span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] text-xs">
            <span className="text-[#767D8A] font-semibold shrink-0">{data.updatedLabel}</span>
            <span className="font-mono-tabular font-bold text-[#181A1F]">{data.updatedValue}</span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] text-xs">
            <span className="text-[#767D8A] font-semibold shrink-0">{data.emailLabel}</span>
            <a
              href={`mailto:${LEGAL_META.email}`}
              className="font-mono-tabular font-bold text-[#1D3557] hover:underline truncate"
            >
              {LEGAL_META.email}
            </a>
          </div>
        </div>
      </section>

      {/* Main 2-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sticky Sidebar: TOC + Contact Box */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 space-y-4">
          <nav
            aria-label={data.tocHeading}
            className="sheet rounded-2xl p-5 space-y-3"
          >
            <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#767D8A]">
              {data.tocHeading}
            </div>
            <ol className="space-y-1">
              {data.sections.map((sec) => (
                <li key={sec.id}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(sec.id)}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs sm:text-sm text-[#4E5563] hover:bg-[#EFEDE6] hover:text-[#181A1F] transition-colors flex items-baseline gap-2.5 cursor-pointer"
                  >
                    <span className="font-mono-tabular text-[11px] font-bold text-[#1D3557] shrink-0">
                      {sec.number}
                    </span>
                    <span className="font-medium leading-snug">{sec.heading}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <div className="sheet rounded-2xl p-5 space-y-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#E7EEF6] text-[#1D3557] flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="M4 7l8 6 8-6" />
              </svg>
            </div>
            <div className="space-y-1">
              <h2 className="font-academic text-lg font-bold text-[#181A1F]">
                {data.contactCardTitle}
              </h2>
              <p className="text-xs text-[#4E5563] leading-relaxed">{data.contactCardDesc}</p>
            </div>
            <div className="rounded-xl bg-[#EFEDE6] px-3.5 py-2.5 font-mono-tabular text-xs font-semibold text-[#181A1F] break-all">
              {LEGAL_META.email}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenContact}
                className="btn-primary text-xs py-2 px-3.5 rounded-lg flex-1"
              >
                {data.openContactBtn}
              </button>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="btn-secondary text-xs py-2 px-3.5 rounded-lg"
              >
                {copiedEmail ? t.app.copied : t.app.copy}
              </button>
            </div>
          </div>
        </aside>

        {/* Right Main Sections */}
        <article className="lg:col-span-8 space-y-4">
          {data.sections.map((sec) => (
            <section
              key={sec.id}
              id={`legal-sec-${sec.id}`}
              className="sheet rounded-2xl p-6 sm:p-8 space-y-4 scroll-mt-24"
            >
              <div className="flex items-baseline gap-3">
                <span className="font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-lg bg-[#E7EEF6] text-[#1D3557] shrink-0">
                  {sec.number}
                </span>
                <h2 className="font-academic text-xl sm:text-2xl font-bold text-[#181A1F] leading-snug">
                  {sec.heading}
                </h2>
              </div>

              <div className="space-y-3 text-sm sm:text-[15px] text-[#4E5563] leading-relaxed">
                {sec.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>

              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="space-y-2.5 pt-1">
                  {sec.bullets.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 rounded-xl bg-[#EFEDE6] px-4 py-3 text-xs sm:text-sm text-[#181A1F] leading-relaxed"
                    >
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-[#1D3557] mt-2 shrink-0"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}

              {sec.highlight && (
                <div className="rounded-xl bg-[#E7EEF6] px-4 py-3.5 space-y-1">
                  <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[#1D3557]">
                    {sec.highlight.label}
                  </div>
                  <p className="text-xs sm:text-sm text-[#181A1F] leading-relaxed">
                    {sec.highlight.body}
                  </p>
                </div>
              )}
            </section>
          ))}
        </article>
      </div>
    </main>
  );
};
