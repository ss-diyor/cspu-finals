import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { ContactTopic } from '../types/quiz';
import { quizService } from '../services/quizService';
import {
  getRateLimitCooldownSec,
  parseRateLimitSeconds,
  setRateLimitCooldown,
} from '../lib/rateLimit';

const CONTACT_OWNER_NAME = 'Diyorbek Sultanov';
const CONTACT_EMAIL = 'diyorbeksultanov.ss@gmail.com';
const CONTACT_GITHUB_URL = 'https://github.com/ss-diyor';
const CONTACT_GITHUB_LABEL = 'github.com/ss-diyor';
const CONTACT_WEBSITE_URL = 'https://diyorsultanov.uz';
const CONTACT_WEBSITE_LABEL = 'diyorsultanov.uz';

interface TopicConfig {
  key: ContactTopic;
  code: string;
  color: string;
}

const TOPICS: TopicConfig[] = [
  { key: 'exam', code: 'EXAM-01', color: '#2E5BFF' },
  { key: 'tech', code: 'TECH-02', color: '#E8453C' },
  { key: 'collab', code: 'COLLAB-03', color: '#17A673' },
  { key: 'other', code: 'NOTE-04', color: '#D98D0B' },
];

function getTashkentNow(): { time: string; date: string; isOfficeHours: boolean } {
  const now = new Date();
  try {
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tashkent',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const hour = Number(time.split(':')[0]);
    return { time, date, isOfficeHours: hour >= 9 && hour < 19 };
  } catch {
    return {
      time: now.toTimeString().slice(0, 5),
      date: now.toISOString().slice(0, 10),
      isOfficeHours: true,
    };
  }
}

export const ContactPage: React.FC = () => {
  const { t, errorText } = useI18n();
  const [clock, setClock] = useState(getTashkentNow);

  const [topic, setTopic] = useState<ContactTopic>('exam');
  const [senderName, setSenderName] = useState('');
  const [senderGroup, setSenderGroup] = useState('');
  const [replyContact, setReplyContact] = useState('');
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submittedSlip, setSubmittedSlip] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(() => getRateLimitCooldownSec('contact_send'));

  const [copiedEmail, setCopiedEmail] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const postcardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const tid = window.setInterval(() => setClock(getTashkentNow()), 15000);
    return () => window.clearInterval(tid);
  }, []);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const tid = window.setInterval(() => {
      setCooldownSec(getRateLimitCooldownSec('contact_send'));
    }, 500);
    return () => window.clearInterval(tid);
  }, [cooldownSec]);

  const activeTopicCfg = TOPICS.find((item) => item.key === topic) ?? TOPICS[0];

  const getTopicLabel = (key: ContactTopic, short = false): string => {
    if (key === 'exam') return short ? t.contact.topicExamShort : t.contact.topicExam;
    if (key === 'tech') return short ? t.contact.topicTechShort : t.contact.topicTech;
    if (key === 'collab') return short ? t.contact.topicCollabShort : t.contact.topicCollab;
    return short ? t.contact.topicOtherShort : t.contact.topicOther;
  };

  const resetStampedIfEditing = () => {
    if (submittedSlip) setSubmittedSlip(null);
    if (error) setError(null);
  };

  const handlePostcardMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = postcardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `rotateX(${(-py * 5.5).toFixed(2)}deg) rotateY(${(px * 6.5).toFixed(2)}deg)`;
  };

  const handlePostcardLeave = () => {
    const el = postcardRef.current;
    if (el) el.style.transform = 'rotateX(0deg) rotateY(0deg)';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rem = getRateLimitCooldownSec('contact_send');
    if (rem > 0) {
      setCooldownSec(rem);
      setError(t.errors.RATE_LIMITED_SEC.replace('{sec}', String(rem)));
      return;
    }

    const cleanName = senderName.trim();
    const cleanReply = replyContact.trim();
    const cleanMsg = message.trim();
    if (cleanName.length < 2 || cleanReply.length < 3 || cleanMsg.length < 8) {
      setError(t.errors.CONTACT_INVALID_INPUT);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await quizService.submitContactMessage({
        topic,
        sender_name: cleanName,
        sender_group: senderGroup.trim() || null,
        reply_contact: cleanReply,
        message: cleanMsg,
      });
      setSubmittedSlip(res.slip_code);
    } catch (err) {
      const rlSec = parseRateLimitSeconds(err);
      if (rlSec) {
        setRateLimitCooldown('contact_send', rlSec);
        setCooldownSec(rlSec);
      }
      setError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSenderName('');
    setSenderGroup('');
    setReplyContact('');
    setMessage('');
    setSubmittedSlip(null);
    setError(null);
    setTopic('exam');
  };

  const handleCopyEmail = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(CONTACT_EMAIL).catch(() => {});
    }
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1800);
  };

  const contactLine = [senderGroup.trim(), replyContact.trim()].filter(Boolean).join(' · ');
  const yearNow = new Date().getFullYear();

  const faqs = [
    { q: t.contact.faq1Q, a: t.contact.faq1A },
    { q: t.contact.faq2Q, a: t.contact.faq2A },
    { q: t.contact.faq3Q, a: t.contact.faq3A },
    { q: t.contact.faq4Q, a: t.contact.faq4A },
  ];

  const quickPrompts = [
    { label: t.contact.promptLiveLabel, fill: t.contact.promptLiveFill },
    { label: t.contact.promptSubjectLabel, fill: t.contact.promptSubjectFill },
    { label: t.contact.promptOtpLabel, fill: t.contact.promptOtpFill },
  ];

  return (
    <main className="w-full max-w-[1920px] mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 pt-3 sm:pt-5 pb-16 space-y-7">
      {/* SECTION 1: EDITORIAL MASTHEAD (NO KICKER BOX; TITLE: "Dispatch Desk") */}
      <section className="sheet rounded-3xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-academic text-4xl sm:text-5xl lg:text-6xl font-bold leading-none text-[#181A1F]">
              {t.contact.heroTitle}{' '}
              <span className="italic font-semibold text-[#1D3557]">
                {t.contact.heroTitleAccent}
              </span>
            </h1>

            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#EFEDE6] font-mono-tabular text-xs font-medium text-[#4E5563]">
              <span
                className="contact-status-dot w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: clock.isOfficeHours ? '#17A673' : '#F5B21B' }}
              />
              <span>{clock.isOfficeHours ? t.contact.statusOnline : t.contact.statusEvening}</span>
              <span>{clock.time}</span>
            </span>
          </div>

          <p className="text-sm sm:text-base text-[#4E5563] leading-relaxed max-w-2xl">
            {t.contact.heroLead}
          </p>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-[#EFEDE6] p-5 space-y-2.5">
          <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#1D3557]">
            {t.contact.orderHeading}
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] text-xs">
            <span className="text-[#767D8A] font-semibold">{t.contact.avgResponseLabel}</span>
            <span className="font-mono-tabular font-bold text-[#181A1F]">
              {t.contact.avgResponseValue}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] text-xs">
            <span className="text-[#767D8A] font-semibold">{t.contact.workHoursLabel}</span>
            <span className="font-mono-tabular font-bold text-[#181A1F]">
              {t.contact.workHoursValue}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] text-xs">
            <span className="text-[#767D8A] font-semibold shrink-0">
              {t.contact.primaryChannelLabel}
            </span>
            <span className="font-mono-tabular font-bold text-[#181A1F] truncate">
              {CONTACT_EMAIL}
            </span>
          </div>
        </div>
      </section>

      {/* SECTION 2: COMPOSER FORM + LIVE DISPATCH POSTCARD PREVIEW */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-start">
        {/* Left: Form Composer */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="lg:col-span-7 sheet rounded-3xl p-6 sm:p-9 space-y-6"
        >
          {/* Step 1: Topic Selector */}
          <div>
            <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#767D8A] mb-3">
              {t.contact.stepTopic}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {TOPICS.map((item) => {
                const isActive = topic === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setTopic(item.key);
                      resetStampedIfEditing();
                    }}
                    className={`px-4 py-3.5 rounded-xl flex items-center gap-3 text-left text-xs sm:text-sm font-bold cursor-pointer transition-all active:scale-[0.98] ${
                      isActive ? 'text-white' : 'bg-[#EFEDE6] text-[#181A1F] hover:bg-[#E5E2D9]'
                    }`}
                    style={isActive ? { backgroundColor: item.color, color: '#FFFFFF' } : undefined}
                  >
                    <span
                      className="w-3 h-3 rounded shrink-0"
                      style={{ backgroundColor: isActive ? '#FFFFFF' : item.color }}
                    />
                    <span>{getTopicLabel(item.key)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Sender Info */}
          <div>
            <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#767D8A] mb-3">
              {t.contact.stepSender}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                maxLength={60}
                required
                value={senderName}
                onChange={(e) => {
                  setSenderName(e.target.value);
                  resetStampedIfEditing();
                }}
                placeholder={t.contact.namePlaceholder}
                className="field-input rounded-xl py-3 px-4 text-sm"
              />
              <input
                type="text"
                maxLength={60}
                value={senderGroup}
                onChange={(e) => {
                  setSenderGroup(e.target.value);
                  resetStampedIfEditing();
                }}
                placeholder={t.contact.groupPlaceholder}
                className="field-input rounded-xl py-3 px-4 text-sm"
              />
            </div>
            <div className="mt-3">
              <input
                type="text"
                maxLength={96}
                required
                value={replyContact}
                onChange={(e) => {
                  setReplyContact(e.target.value);
                  resetStampedIfEditing();
                }}
                placeholder={t.contact.replyPlaceholder}
                className="field-input rounded-xl py-3 px-4 text-sm"
              />
            </div>
          </div>

          {/* Step 3: Message */}
          <div>
            <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#767D8A] mb-3">
              {t.contact.stepMessage}
            </div>
            <textarea
              maxLength={600}
              rows={5}
              required
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                resetStampedIfEditing();
              }}
              placeholder={t.contact.messagePlaceholder}
              className="field-input rounded-xl py-3 px-4 text-sm resize-y leading-relaxed"
            />
            <div className="flex flex-wrap gap-2 mt-2.5">
              {quickPrompts.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  onClick={() => {
                    setMessage(qp.fill);
                    resetStampedIfEditing();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#EFEDE6] text-[#4E5563] hover:bg-[#E7EEF6] hover:text-[#1D3557] text-xs font-semibold cursor-pointer transition-colors"
                >
                  {qp.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm font-medium"
            >
              {error}
            </div>
          )}

          {submittedSlip && !error && (
            <div
              role="status"
              className="rounded-xl bg-[#E5F2EC] text-[#1F6B48] px-4 py-3 text-sm font-semibold"
            >
              {t.contact.sentSuccess.replace('{slip}', `SLIP #${submittedSlip}`)}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <span className="font-mono-tabular text-xs font-semibold text-[#767D8A]">
              {message.length} / 600 {t.contact.charUnit}
            </span>
            <button
              type="submit"
              disabled={submitting || cooldownSec > 0}
              className="btn-primary rounded-xl px-6 py-3.5 text-sm font-bold"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 5L2 12.5l7 2.3L18 8l-6.3 8.2.2 4.3 3.2-3 4.3 2.5L21 5z" />
              </svg>
              <span>
                {submitting
                  ? t.contact.submittingButton
                  : cooldownSec > 0
                    ? `${t.contact.submitButton} (${cooldownSec} ${t.app.secondsShort})`
                    : t.contact.submitButton}
              </span>
            </button>
          </div>
        </form>

        {/* Right: Live Academic Postcard Preview (NO top stripe/borderline + crisp centered BrandLogo stamp) */}
        <aside className="lg:col-span-5 lg:sticky lg:top-6 space-y-4" style={{ perspective: '1100px' }}>
          <div
            ref={postcardRef}
            onMouseMove={handlePostcardMove}
            onMouseLeave={handlePostcardLeave}
            className={`contact-postcard relative rounded-3xl p-6 sm:p-7 overflow-hidden space-y-5 ${
              submittedSlip ? 'is-stamped' : ''
            }`}
          >
            {/* Card Header: Slip Code + Topic Pill on Left, Refined Corner BrandLogo Stamp on Right */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#767D8A]">
                  {submittedSlip ? `SLIP #${submittedSlip}` : `SLIP #CSPU-${yearNow}-PREVIEW`}
                </div>
                <div
                  className="inline-block mt-2 px-3 py-1.5 rounded-lg font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-white transition-colors"
                  style={{ backgroundColor: activeTopicCfg.color }}
                >
                  {activeTopicCfg.code} &middot; {getTopicLabel(topic, true)}
                </div>
              </div>

              {/* Refined Corner Site Logo Stamp (exact BrandLogo proportions, centered cleanly) */}
              <div
                className="w-[74px] rounded-2xl p-2 flex flex-col items-center justify-between gap-1.5 shrink-0 text-white transition-colors"
                style={{
                  backgroundColor: activeTopicCfg.color,
                  boxShadow: '0 8px 20px rgba(24, 26, 31, 0.16)',
                }}
              >
                <span className="font-mono-tabular text-[9px] font-bold tracking-[0.14em] uppercase opacity-90 leading-none pt-0.5">
                  CSPU
                </span>
                <svg
                  viewBox="0 0 64 64"
                  className="w-10 h-10 block"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect width="64" height="64" rx="14" fill="rgba(255, 255, 255, 0.18)" />
                  <rect x="14" y="16" width="36" height="6" rx="2.5" fill="#FFFFFF" />
                  <rect x="14" y="29" width="26" height="6" rx="2.5" fill="#FFFFFF" />
                  <rect x="14" y="42" width="18" height="6" rx="2.5" fill="rgba(255, 255, 255, 0.72)" />
                </svg>
                <span className="font-mono-tabular text-[10px] font-bold tracking-wider leading-none pb-0.5">
                  {yearNow}
                </span>
              </div>
            </div>

            {/* Recipient & Sender Blocks */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#EFEDE6] px-4 py-3">
                <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-widest text-[#767D8A]">
                  {t.contact.recipientLabel}
                </div>
                <div className="font-academic text-sm font-bold text-[#181A1F] mt-1">
                  {CONTACT_OWNER_NAME}
                </div>
                <div className="text-xs text-[#4E5563] mt-0.5">{t.contact.recipientLocation}</div>
              </div>

              <div className="rounded-2xl bg-[#EFEDE6] px-4 py-3 min-w-0">
                <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-widest text-[#767D8A]">
                  {t.contact.senderLabel}
                </div>
                <div className="font-academic text-sm font-bold text-[#181A1F] mt-1 break-words">
                  {senderName.trim() || t.contact.senderPlaceholder}
                </div>
                <div className="text-xs text-[#4E5563] mt-0.5 break-words">
                  {contactLine || t.contact.contactPlaceholder}
                </div>
              </div>
            </div>

            {/* Live Message Preview */}
            <div className="rounded-2xl bg-[#EFEDE6] p-5 min-h-[156px] flex flex-col justify-between gap-4">
              <p
                className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${
                  message.trim() ? 'text-[#181A1F]' : 'text-[#767D8A] italic'
                }`}
              >
                {message.trim() || t.contact.previewPlaceholder}
              </p>
              <div className="flex items-center justify-between gap-3 font-mono-tabular text-[11px] font-semibold text-[#767D8A]">
                <span>{clock.date}</span>
                <span>{submittedSlip ? t.contact.statusAccepted : t.contact.statusDraft}</span>
              </div>
            </div>

            {/* Animated Acceptance Ink Stamp Overlay */}
            <div
              className="contact-stamp-overlay absolute right-5 bottom-14 w-32 h-32 pointer-events-none"
              aria-hidden="true"
            >
              <svg viewBox="0 0 120 120" className="w-full h-full">
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke="#17A673"
                  strokeWidth="5"
                  strokeDasharray="6 3"
                />
                <circle cx="60" cy="60" r="44" fill="#E3F4EC" />
                <text
                  x="60"
                  y="54"
                  textAnchor="middle"
                  fill="#13684A"
                  fontSize="11.5"
                  fontWeight="800"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {t.contact.stampLine1}
                </text>
                <text
                  x="60"
                  y="69"
                  textAnchor="middle"
                  fill="#13684A"
                  fontSize="11.5"
                  fontWeight="800"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {t.contact.stampLine2}
                </text>
                <text
                  x="60"
                  y="84"
                  textAnchor="middle"
                  fill="#17A673"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  CSPU {yearNow}
                </text>
              </svg>
            </div>
          </div>

          {submittedSlip && (
            <div className="rounded-2xl bg-[#E5F2EC] text-[#1F6B48] px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-semibold">
              <span>{t.contact.receiptLabel.replace('{slip}', `SLIP #${submittedSlip}`)}</span>
              <button
                type="button"
                onClick={handleReset}
                className="btn-primary text-xs py-2 px-3.5 rounded-lg"
              >
                {t.contact.newMessageButton}
              </button>
            </div>
          )}
        </aside>
      </section>

      {/* SECTION 3: DIRECT VERIFIED CHANNELS (EMAIL, GITHUB, WEBSITE) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {/* Email Card */}
        <article className="sheet rounded-2xl p-6 flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5">
          <div>
            <div className="w-11 h-11 rounded-xl bg-[#E5F2EC] text-[#1F6B48] flex items-center justify-center">
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="M4 7l8 6 8-6" />
              </svg>
            </div>
            <h2 className="font-academic text-xl font-bold text-[#181A1F] mt-4">
              {t.contact.channelEmailTitle}
            </h2>
            <div className="font-mono-tabular text-xs sm:text-sm text-[#4E5563] mt-1 break-all">
              {CONTACT_EMAIL}
            </div>
            <p className="text-xs text-[#767D8A] mt-2">{t.contact.channelEmailMeta}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyEmail}
              className="btn-primary text-xs py-2 px-3.5 rounded-lg"
            >
              {copiedEmail ? t.app.copied : t.app.copy}
            </button>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="btn-secondary text-xs py-2 px-3.5 rounded-lg"
            >
              {t.contact.channelWrite}
            </a>
          </div>
        </article>

        {/* GitHub Card */}
        <article className="sheet rounded-2xl p-6 flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5">
          <div>
            <div className="w-11 h-11 rounded-xl bg-[#EFEDE6] text-[#181A1F] flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.54 2.87 8.39 6.84 9.75.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.37-2.22-.26-4.55-1.14-4.55-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.35 9.35 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
              </svg>
            </div>
            <h2 className="font-academic text-xl font-bold text-[#181A1F] mt-4">
              {t.contact.channelGithubTitle}
            </h2>
            <div className="font-mono-tabular text-xs sm:text-sm text-[#4E5563] mt-1">
              {CONTACT_GITHUB_LABEL}
            </div>
            <p className="text-xs text-[#767D8A] mt-2">{t.contact.channelGithubMeta}</p>
          </div>
          <div>
            <a
              href={CONTACT_GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs py-2 px-3.5 rounded-lg"
            >
              {t.contact.channelGithubAction}
            </a>
          </div>
        </article>

        {/* Website Card */}
        <article className="sheet rounded-2xl p-6 flex flex-col justify-between gap-5 transition-transform hover:-translate-y-0.5">
          <div>
            <div className="w-11 h-11 rounded-xl bg-[#E7EEF6] text-[#1D3557] flex items-center justify-center">
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
              </svg>
            </div>
            <h2 className="font-academic text-xl font-bold text-[#181A1F] mt-4">
              {t.contact.channelWebsiteTitle}
            </h2>
            <div className="font-mono-tabular text-xs sm:text-sm text-[#4E5563] mt-1">
              {CONTACT_WEBSITE_LABEL}
            </div>
            <p className="text-xs text-[#767D8A] mt-2">{t.contact.channelWebsiteMeta}</p>
          </div>
          <div>
            <a
              href={CONTACT_WEBSITE_URL}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs py-2 px-3.5 rounded-lg"
            >
              {t.contact.channelWebsiteAction}
            </a>
          </div>
        </article>
      </section>

      {/* SECTION 4: QUICK FAQ ACCORDION */}
      <section className="sheet rounded-3xl p-6 sm:p-9 space-y-5">
        <div>
          <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#1D3557]">
            {t.contact.faqEyebrow}
          </div>
          <h2 className="font-academic text-2xl sm:text-3xl font-bold text-[#181A1F] mt-1">
            {t.contact.faqHeading}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="rounded-2xl bg-[#EFEDE6] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq((prev) => (prev === idx ? null : idx))}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left text-sm sm:text-base font-bold text-[#181A1F] cursor-pointer"
                >
                  <span>{item.q}</span>
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 ${
                      isOpen
                        ? 'bg-[#1D3557] text-[#FFFFFF] rotate-45'
                        : 'bg-[#FFFFFF] text-[#1D3557]'
                    }`}
                  >
                    <svg
                      viewBox="0 0 16 16"
                      className="w-3.5 h-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M8 3v10M3 8h10" />
                    </svg>
                  </span>
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-[#4E5563] leading-relaxed">{item.a}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
};
