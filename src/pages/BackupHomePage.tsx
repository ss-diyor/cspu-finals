import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { JoinSessionResult, Locale, PublicQuizSummary, StudentProfile } from '../types/quiz';
import { quizService } from '../services/quizService';
import { readCachedStudentProfile, subscribeStudentAuth } from '../lib/studentAuth';
import { normalizeOtpInput } from '../lib/format';
import {
  getRateLimitCooldownSec,
  parseRateLimitSeconds,
  recordRateLimitFailure,
  resetRateLimitGuard,
  setRateLimitCooldown,
} from '../lib/rateLimit';
import '../styles/wisdomBackup.css';

interface BackupHomePageProps {
  onJoined: (result: JoinSessionResult) => void;
  onOpenPracticeQuiz: (quizId: string) => void;
  onOpenAllPractice: () => void;
  onOpenLiveArena: (pin?: string) => void;
  onOpenProfile: () => void;
  onOpenVerify: () => void;
  onOpenContact: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onOpenMainHome: () => void;
}

const LOCALES: Array<{ code: Locale; label: string; nativeName: string }> = [
  { code: 'uz', label: 'UZ', nativeName: 'Oʻzbekcha' },
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'ru', label: 'RU', nativeName: 'Русский' },
];

type HeroCommandMode = 'otp' | 'practice' | 'arena';
type PhoneTabKey = 'otp' | 'practice' | 'live' | 'cert';

const COPY = {
  uz: {
    navHome: 'Bosh sahifa',
    navOtp: 'OTP kirish',
    navPractice: 'Ochiq testlar',
    navArena: 'Live Arena',
    navVerify: 'QR tekshiruv',
    navContact: 'Aloqa',
    pillTag: 'Akademik baholashga yangi yondashuv',
    pillMore: 'Batafsil',
    heroTitleTop: 'Akademik testlarni',
    heroTitleBottom: 'Tez va qulay topshiring',
    heroSub:
      'CSPU Finals OTP kodli nazorat imtihonlari, ochiq fan mashqlari, jonli Live Arena oʻyinlari va rasmiy QR sertifikatlarni bitta tizimda birlashtiradi.',
    phOtp: 'OTP kodni kiriting (masalan: SYNC-2026)...',
    phPractice: 'Fan yoki test nomini qidiring...',
    phArena: '6 xonali Live Arena PIN kodini kiriting...',
    chipOtp: 'OTP imtihon',
    chipPractice: 'Ochiq testlar',
    chipArena: 'Live Arena',
    platDesktop: 'Kompyuter',
    platMobile: 'Mobil',
    platProjector: 'Proyektor',
    platPrint: 'A4 Imtihon',
    sec2Title: 'Aqlli baholash uchun yaratilgan',
    sec2Lead:
      'Barchasi bir joyda — nazorat imtihonlari, ochiq fan mashqlari, jonli auditoriya oʻyinlari va natijalar tahlili yagona platformada birlashtirilgan.',
    card1Title: 'Jonli guruh sinovlari',
    card1Desc:
      'Barcha talabalar bir vaqtda OTP yoki 6 xonali PIN orqali qoʻshiladi, natijalar ekranda jonli yangilanadi.',
    card2Title: 'CSPU Finals bilan tezroq tayyorlaning',
    card2Desc:
      'Savollar banki, guruh roʻyxati, ochiq testlar va QR sertifikatlar oʻzaro avtomatik bogʻlangan.',
    card3Title: 'Taraqqiyotingizni kuzating',
    card3Desc:
      'Natijalaringizni tahlil qiling, 14 kunlik faollikni kuzating va oʻsishingizni real vaqtda koʻring.',
    card4Title: 'Barcha fanlar bitta joyda',
    card4Desc:
      'Ochiq fan savollari, izohlar, A4 bosma imtihon varaqalari va arxivlangan banklarga bitta joydan kiring.',
    sec3Title: 'Talaba kabineti doimo yoningizda',
    sec3Lead:
      'Istalgan vaqtda va istalgan qurilmada kiring — OTP imtihonlar, ochiq mashqlar, Live Arena oʻrinlari va sertifikatlaringiz bir joyda.',
    call1Title: 'Kunlik ochiq mashqlar',
    call1Desc: '10, 30 yoki 200 ta savoldan iborat qisqa mashgʻulotlar bilan yakuniy nazoratga tayyorlaning.',
    call2Title: 'Shaxsiy ID va PIN himoya',
    call2Desc: 'Talaba ID yoki HEMIS kodingiz va 4–6 raqamli PIN bilan parolsiz va xavfsiz kirish.',
    call3Title: 'Live Arena podiumi',
    call3Desc: 'Auditoriyadagi barcha jonli oʻyin ballaringiz va egallagan oʻrinlaringiz tarixda saqlanadi.',
    call4Title: 'Rasmiy QR sertifikatlar',
    call4Desc: 'Berilgan har bir sertifikat noyob seriya raqamiga ega va /verify orqali bir soniyada tekshiriladi.',
    sec4Title: 'Hamma uchun sodda va qulay rejimlar',
    sec4Lead:
      'Kerakli formatni tanlang — platformaning barcha imkoniyatlari talabalar va oʻqituvchilar uchun 100% bepul.',
    sec5Title: 'Cheksiz akademik imkoniyatlar',
    sec5Lead:
      'Talabalar uchun qulay mashq vositalari va oʻqituvchilar uchun mukammal boshqaruv paneli bitta ekotizimda.',
    sec6Title: 'Istalgan qurilmada qulay ishlang',
    sec6Lead:
      'Kompyuter brauzeri, auditoriya proyektori yoki telefoningizdan foydalaning — barcha natijalaringiz doimo sinxronlanadi.',
    ctaTitleTop: 'Savollaringiz bormi?',
    ctaTitleBottom: 'Biz bilan bogʻlaning',
    ctaLead:
      'Imtihonlar, savollar banki yoki talaba kabineti boʻyicha savollaringizga Dispatch Desk orqali tezkor javob beramiz.',
    ctaBtn: 'Biz bilan bogʻlanish',
    openCabinetBtn: 'Kabinetni ochish (/profile)',
    mainHomeLink: 'Asosiy bosh sahifa (/)',
    noQuizMatch: 'Mos ochiq test topilmadi — barcha ochiq testlarni koʻrish',
  },
  en: {
    navHome: 'Home',
    navOtp: 'OTP Join',
    navPractice: 'Open Tests',
    navArena: 'Live Arena',
    navVerify: 'QR Verify',
    navContact: 'Contact',
    pillTag: 'A fresh approach to academic testing',
    pillMore: 'Learn more',
    heroTitleTop: 'Take academic exams',
    heroTitleBottom: 'Fast and effortlessly',
    heroSub:
      'CSPU Finals brings OTP-secured exams, open subject practice banks, live classroom Arena games, and verified QR certificates into one bright platform.',
    phOtp: 'Enter OTP code (e.g. SYNC-2026)...',
    phPractice: 'Search subject or quiz title...',
    phArena: 'Enter 6-digit Live Arena PIN...',
    chipOtp: 'OTP Exam',
    chipPractice: 'Open Tests',
    chipArena: 'Live Arena',
    platDesktop: 'Desktop',
    platMobile: 'Mobile',
    platProjector: 'Projector',
    platPrint: 'A4 Print',
    sec2Title: 'Built for smarter assessment',
    sec2Lead:
      'Everything in one place — formal OTP testing, self-paced subject drills, interactive classroom races, and analytics.',
    card1Title: 'Real-time group sessions',
    card1Desc:
      'Students join simultaneously with an OTP or 6-digit PIN while scores update live on screen.',
    card2Title: 'Prepare faster with CSPU Finals',
    card2Desc:
      'Question banks, student rosters, open practice, and QR certificates stay synced automatically.',
    card3Title: 'Track your progress',
    card3Desc:
      'Analyze accuracy trends, review 14-day study consistency, and monitor growth in real time.',
    card4Title: 'Every subject in one hub',
    card4Desc:
      'Access open question banks, detailed explanations, printable A4 papers, and archived versions.',
    sec3Title: 'Student Cabinet always with you',
    sec3Lead:
      'Access anytime on any device — OTP exams, open practice runs, Live Arena ranks, and certificates together.',
    call1Title: 'Daily open practice',
    call1Desc: 'Build confidence for finals with 10, 30, or 200 question practice presets.',
    call2Title: 'Student ID & PIN access',
    call2Desc: 'Fast passwordless sign-in with your Student ID / HEMIS code and personal PIN.',
    call3Title: 'Live Arena podiums',
    call3Desc: 'Every classroom game score, streak, and podium finish stays recorded in your cabinet.',
    call4Title: 'Official QR certificates',
    call4Desc: 'Each certificate carries a unique serial verifiable instantly at /verify.',
    sec4Title: 'Simple modes for every session',
    sec4Lead:
      'Pick the format your class needs — every capability is 100% free for students and instructors.',
    sec5Title: 'Limitless academic capabilities',
    sec5Lead:
      'Effortless study tools for students and a refined control center for instructors.',
    sec6Title: 'Learn seamlessly on any device',
    sec6Lead:
      'Use desktop browsers, classroom projectors, or mobile phones with instant cloud synchronization.',
    ctaTitleTop: 'Have questions?',
    ctaTitleBottom: 'Get in touch with us',
    ctaLead:
      'Our team is ready to help with exam setup, question banks, or student profile questions via Dispatch Desk.',
    ctaBtn: 'Contact us',
    openCabinetBtn: 'Open Cabinet (/profile)',
    mainHomeLink: 'Main Homepage (/)',
    noQuizMatch: 'No matching quiz found — browse all open tests',
  },
  ru: {
    navHome: 'Главная',
    navOtp: 'Вход по OTP',
    navPractice: 'Открытые тесты',
    navArena: 'Live Arena',
    navVerify: 'QR проверка',
    navContact: 'Контакты',
    pillTag: 'Новый подход к учебному тестированию',
    pillMore: 'Подробнее',
    heroTitleTop: 'Сдавайте учебные тесты',
    heroTitleBottom: 'Быстро и удобно',
    heroSub:
      'CSPU Finals объединяет контрольные OTP-экзамены, открытые тренировочные тесты, живую Live Arena и официальные QR-сертификаты.',
    phOtp: 'Введите OTP-код (например: SYNC-2026)...',
    phPractice: 'Поиск предмета или теста...',
    phArena: 'Введите 6-значный PIN Live Arena...',
    chipOtp: 'OTP экзамен',
    chipPractice: 'Открытые тесты',
    chipArena: 'Live Arena',
    platDesktop: 'Компьютер',
    platMobile: 'Мобильный',
    platProjector: 'Проектор',
    platPrint: 'Печать A4',
    sec2Title: 'Создано для умного оценивания',
    sec2Lead:
      'Всё в одном месте — контрольные экзамены, открытые тренировки, аудиторные игры и аналитика результатов.',
    card1Title: 'Живые групповые сессии',
    card1Desc:
      'Студенты подключаются одновременно по OTP или 6-значному PIN, а рейтинг обновляется в реальном времени.',
    card2Title: 'Готовьтесь быстрее с CSPU Finals',
    card2Desc:
      'Банки вопросов, списки групп, открытые тесты и QR-сертификаты автоматически связаны между собой.',
    card3Title: 'Отслеживайте прогресс',
    card3Desc:
      'Анализируйте точность ответов, следите за 14-дневной активностью и наблюдайте рост результатов.',
    card4Title: 'Все дисциплины в одном месте',
    card4Desc:
      'Открытые банки вопросов, пояснения, генератор билетов A4 и архив прошлых версий.',
    sec3Title: 'Кабинет студента всегда рядом',
    sec3Lead:
      'Заходите с любого устройства — OTP-экзамены, открытые тесты, результаты Live Arena и сертификаты всегда под рукой.',
    call1Title: 'Ежедневные тренировки',
    call1Desc: 'Готовьтесь к экзаменам с быстрыми пресетами на 10, 30 или 200 вопросов.',
    call2Title: 'Вход по ID и PIN',
    call2Desc: 'Безопасный доступ по ID студента / коду HEMIS и личному PIN без сложных паролей.',
    call3Title: 'Подиум Live Arena',
    call3Desc: 'Все очки, серии верных ответов и места в аудиторных играх сохраняются в истории.',
    call4Title: 'Официальные QR-сертификаты',
    call4Desc: 'Каждый сертификат имеет уникальный серийный номер и проверяется на странице /verify.',
    sec4Title: 'Простые режимы для любого занятия',
    sec4Lead:
      'Выберите нужный формат — все функции платформы на 100% бесплатны для студентов и преподавателей.',
    sec5Title: 'Безграничные учебные возможности',
    sec5Lead:
      'Удобные инструменты подготовки для студентов и современная панель управления для преподавателей.',
    sec6Title: 'Учитесь удобно на любом устройстве',
    sec6Lead:
      'Используйте компьютер, проектор в аудитории или смартфон — все результаты синхронизируются мгновенно.',
    ctaTitleTop: 'Есть вопросы?',
    ctaTitleBottom: 'Свяжитесь с нами',
    ctaLead:
      'Мы готовы помочь с экзаменами, банками вопросов или личным кабинетом через Dispatch Desk.',
    ctaBtn: 'Связаться с нами',
    openCabinetBtn: 'Открыть кабинет (/profile)',
    mainHomeLink: 'Основная главная (/)',
    noQuizMatch: 'Совпадений нет — открыть все открытые тесты',
  },
} as const;

export const BackupHomePage: React.FC<BackupHomePageProps> = ({
  onJoined,
  onOpenPracticeQuiz,
  onOpenAllPractice,
  onOpenLiveArena,
  onOpenProfile,
  onOpenVerify,
  onOpenContact,
  onOpenPrivacy,
  onOpenTerms,
  onOpenMainHome,
}) => {
  const { locale, setLocale, t, errorText } = useI18n();
  const c = COPY[locale];

  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(
    readCachedStudentProfile
  );
  const [langOpen, setLangOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const langRef = useRef<HTMLDivElement | null>(null);

  // Command bar & Real Open Practice quizzes
  const [heroMode, setHeroMode] = useState<HeroCommandMode>('otp');
  const [commandQuery, setCommandQuery] = useState('');
  const [resultsOpen, setResultsOpen] = useState(false);
  const [publicQuizzes, setPublicQuizzes] = useState<PublicQuizSummary[]>([]);
  const commandRef = useRef<HTMLDivElement | null>(null);

  // Phone mockup & Selectable violet mode cards
  const [phoneTab, setPhoneTab] = useState<PhoneTabKey>('otp');
  const [selectedCard, setSelectedCard] = useState<'practice' | 'otp' | 'arena'>('arena');

  // Real OTP Join Modal
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(() => getRateLimitCooldownSec('otp_join'));
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeStudentAuth((prof) => setStudentProfile(prof));
  }, []);

  useEffect(() => {
    let active = true;
    void quizService
      .listPublicQuizzes()
      .then((list) => {
        if (active) setPublicQuizzes(list);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const tid = window.setInterval(() => {
      setCooldownSec(getRateLimitCooldownSec('otp_join'));
    }, 500);
    return () => window.clearInterval(tid);
  }, [cooldownSec]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
      if (commandRef.current && !commandRef.current.contains(e.target as Node)) {
        setResultsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangOpen(false);
        setResultsOpen(false);
        setOtpModalOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const studentShortLabel = studentProfile
    ? studentProfile.full_name.trim().split(/\s+/)[0] || studentProfile.student_code
    : t.studentProfile.navLabel;

  const filteredQuizzes = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    return publicQuizzes
      .filter(
        (item) =>
          !q ||
          item.title.toLowerCase().includes(q) ||
          (item.subject ?? '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [publicQuizzes, commandQuery]);

  const openOtpModal = (prefill?: string) => {
    setOtpError(null);
    if (prefill !== undefined) {
      setOtpCode(normalizeOtpInput(prefill));
    }
    const prof = readCachedStudentProfile();
    if (prof) {
      setDisplayName((prev) => (prev.trim() ? prev : prof.full_name));
      setStudentId((prev) => (prev.trim() ? prev : prof.student_code));
    }
    setOtpModalOpen(true);
    window.setTimeout(() => otpInputRef.current?.focus(), 60);
  };

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = commandQuery.trim();
    if (heroMode === 'practice') {
      if (filteredQuizzes.length > 0 && clean) {
        onOpenPracticeQuiz(filteredQuizzes[0].id);
      } else {
        onOpenAllPractice();
      }
      return;
    }
    if (heroMode === 'arena') {
      onOpenLiveArena(clean);
      return;
    }
    openOtpModal(clean);
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rem = getRateLimitCooldownSec('otp_join');
    if (rem > 0) {
      setCooldownSec(rem);
      setOtpError(t.errors.RATE_LIMITED_SEC.replace('{sec}', String(rem)));
      return;
    }
    setOtpError(null);
    setOtpLoading(true);
    try {
      const joined = await quizService.joinWithOtp(otpCode, displayName, studentId);
      void quizService.attachStudentActivity('otp', joined.participant_id, joined.access_token);
      resetRateLimitGuard('otp_join');
      setCooldownSec(0);
      setOtpModalOpen(false);
      onJoined(joined);
    } catch (err) {
      const serverRl = parseRateLimitSeconds(err);
      if (serverRl) {
        setRateLimitCooldown('otp_join', serverRl);
        setCooldownSec(serverRl);
      } else {
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.includes('INVALID_OTP') ||
          msg.includes('OTP_INACTIVE') ||
          msg.includes('OTP_EXPIRED') ||
          msg.includes('OTP_EXHAUSTED')
        ) {
          const { cooldownSec: nextCd } = recordRateLimitFailure('otp_join');
          if (nextCd > 0) setCooldownSec(nextCd);
        }
      }
      setOtpError(errorText(err));
    } finally {
      setOtpLoading(false);
    }
  };

  const commandPlaceholder =
    heroMode === 'practice' ? c.phPractice : heroMode === 'arena' ? c.phArena : c.phOtp;

  return (
    <div className="wisdom-page">
      {/* FIXED OCEAN-SKY HEADER */}
      <header className="wisdom-nav">
        <div className="wisdom-container wisdom-nav-inner">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="wisdom-brand"
          >
            <span className="wisdom-brand-logo" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 64 64" fill="none">
                <rect x="10" y="14" width="44" height="7" rx="3.5" fill="#FFFFFF" />
                <rect x="10" y="28" width="32" height="7" rx="3.5" fill="#FFFFFF" />
                <rect x="10" y="42" width="22" height="7" rx="3.5" fill="#B9E6FE" />
              </svg>
            </span>
            <span className="wisdom-brand-text">CSPU Finals</span>
          </button>

          <nav className="wisdom-center-pill" aria-label="Primary navigation">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="wisdom-nav-item is-active"
            >
              {c.navHome}
            </button>
            <button type="button" onClick={() => openOtpModal()} className="wisdom-nav-item">
              {c.navOtp}
            </button>
            <button type="button" onClick={onOpenAllPractice} className="wisdom-nav-item">
              {c.navPractice}
            </button>
            <button type="button" onClick={() => onOpenLiveArena()} className="wisdom-nav-item">
              {c.navArena}
            </button>
            <button type="button" onClick={onOpenVerify} className="wisdom-nav-item">
              {c.navVerify}
            </button>
            <button type="button" onClick={onOpenContact} className="wisdom-nav-item">
              {c.navContact}
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <div ref={langRef} className="relative">
              <button
                type="button"
                onClick={() => setLangOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                className="wisdom-globe-btn font-mono-tabular"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
                </svg>
                <span>{locale.toUpperCase()}</span>
              </button>

              {langOpen && (
                <div className="wisdom-lang-menu" role="listbox">
                  {LOCALES.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      role="option"
                      aria-selected={item.code === locale}
                      onClick={() => {
                        setLocale(item.code);
                        setLangOpen(false);
                      }}
                      className={`wisdom-lang-choice ${
                        item.code === locale ? 'is-selected' : ''
                      }`}
                    >
                      <span>{item.nativeName}</span>
                      <span className="font-mono-tabular text-[11px]">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenProfile}
              className="wisdom-btn-blue max-w-[140px]"
            >
              <span className="truncate">{studentShortLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Menu"
              className="wisdom-mobile-btn"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden px-4 pb-3 pt-2 border-t border-white/15 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openOtpModal();
              }}
              className="wisdom-nav-item"
            >
              {c.navOtp}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAllPractice();
              }}
              className="wisdom-nav-item"
            >
              {c.navPractice}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenLiveArena();
              }}
              className="wisdom-nav-item"
            >
              {c.navArena}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenVerify();
              }}
              className="wisdom-nav-item"
            >
              {c.navVerify}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenContact();
              }}
              className="wisdom-nav-item"
            >
              {c.navContact}
            </button>
          </div>
        )}
      </header>

      {/* SECTION 1: SKY CLOUD HERO + COMMAND SEARCH BAR */}
      <section className="wisdom-sky-band wisdom-hero">
        <div className="wisdom-clouds" aria-hidden="true">
          <div
            className="wisdom-cloud-puff"
            style={{ width: 420, height: 190, top: 70, left: -80 }}
          />
          <div
            className="wisdom-cloud-puff"
            style={{ width: 480, height: 210, top: 110, right: -100 }}
          />
          <div
            className="wisdom-cloud-puff"
            style={{ width: 540, height: 240, bottom: 90, left: '8%' }}
          />
          <div
            className="wisdom-cloud-puff"
            style={{ width: 520, height: 230, bottom: 70, right: '6%' }}
          />
        </div>

        <div className="wisdom-container wisdom-sky-content">
          <a href="#wisdom-features" className="wisdom-announce-pill">
            <span className="wisdom-announce-tag">{c.pillTag}</span>
            <span className="wisdom-announce-link">
              <span>{c.pillMore}</span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </span>
          </a>

          <h1 className="wisdom-hero-h1">
            {c.heroTitleTop}
            <br />
            {c.heroTitleBottom}
          </h1>

          <p className="wisdom-hero-sub">{c.heroSub}</p>

          {/* Interactive Full-Pill Command Bar */}
          <div ref={commandRef} className="wisdom-command-wrap">
            <form onSubmit={handleCommandSubmit} className="wisdom-command-bar" autoComplete="off">
              <span
                className="inline-flex shrink-0"
                style={{ color: '#0BA5EC' }}
                aria-hidden="true"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
              <input
                type="text"
                value={commandQuery}
                onChange={(e) => {
                  setCommandQuery(e.target.value);
                  if (heroMode === 'practice') setResultsOpen(true);
                }}
                onFocus={() => {
                  if (heroMode === 'practice') setResultsOpen(true);
                }}
                placeholder={commandPlaceholder}
                className="wisdom-command-input"
              />
              <div className="wisdom-command-switch" role="group" aria-label="Quick mode">
                <button
                  type="button"
                  onClick={() => {
                    setHeroMode('otp');
                    setResultsOpen(false);
                  }}
                  className={`wisdom-switch-btn font-mono-tabular ${
                    heroMode !== 'arena' ? 'is-active' : ''
                  }`}
                >
                  OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeroMode('arena');
                    setResultsOpen(false);
                  }}
                  className={`wisdom-switch-btn font-mono-tabular ${
                    heroMode === 'arena' ? 'is-active' : ''
                  }`}
                >
                  PIN
                </button>
              </div>
            </form>

            {heroMode === 'practice' && resultsOpen && (
              <div className="wisdom-command-results" role="listbox">
                {filteredQuizzes.length > 0 ? (
                  filteredQuizzes.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setResultsOpen(false);
                        onOpenPracticeQuiz(item.id);
                      }}
                      className="wisdom-result-item"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1A1B1C] truncate">
                          {item.title}
                        </div>
                        <div className="text-xs text-[#667085] mt-0.5 truncate">
                          {item.subject || c.chipPractice}
                        </div>
                      </div>
                      <span className="font-mono-tabular text-xs font-bold text-[#0064EB] shrink-0">
                        {item.question_count}
                      </span>
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setResultsOpen(false);
                      onOpenAllPractice();
                    }}
                    className="wisdom-result-item text-sm font-semibold text-[#0064EB]"
                  >
                    {c.noQuizMatch}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 3 Mode Filter Chips */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setHeroMode('otp');
                setResultsOpen(false);
              }}
              className={`wisdom-mode-chip ${heroMode === 'otp' ? 'is-active' : ''}`}
            >
              {c.chipOtp}
            </button>
            <button
              type="button"
              onClick={() => {
                setHeroMode('practice');
                setResultsOpen(true);
              }}
              className={`wisdom-mode-chip ${heroMode === 'practice' ? 'is-active' : ''}`}
            >
              {c.chipPractice}
            </button>
            <button
              type="button"
              onClick={() => {
                setHeroMode('arena');
                setResultsOpen(false);
              }}
              className={`wisdom-mode-chip ${heroMode === 'arena' ? 'is-active' : ''}`}
            >
              {c.chipArena}
            </button>
          </div>

          {/* Bottom 4-Device Row */}
          <div className="mt-14 flex flex-wrap items-center justify-center gap-x-8 gap-y-5">
            {[
              {
                label: c.platDesktop,
                icon: (
                  <>
                    <rect x="2" y="3" width="20" height="14" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                  </>
                ),
              },
              {
                label: c.platMobile,
                icon: (
                  <>
                    <rect x="5" y="2" width="14" height="20" rx="3" />
                    <path d="M12 18h.01" />
                  </>
                ),
              },
              {
                label: c.platProjector,
                icon: (
                  <>
                    <rect x="2" y="4" width="20" height="12" rx="2" />
                    <path d="M12 16v4M7 20h10" />
                  </>
                ),
              },
              {
                label: c.platPrint,
                icon: (
                  <>
                    <path d="M6 9V2h12v7" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="8" />
                  </>
                ),
              },
            ].map((item, idx) => (
              <React.Fragment key={item.label}>
                {idx > 0 && (
                  <span
                    className="hidden sm:block w-1 h-1 rounded-full bg-[#CBD5E1]"
                    aria-hidden="true"
                  />
                )}
                <div className="flex flex-col items-center gap-2.5 text-[13.5px] font-bold text-[#1A1B1C]">
                  <span className="wisdom-platform-box" aria-hidden="true">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {item.icon}
                    </svg>
                  </span>
                  <span>{item.label}</span>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className="wisdom-sky-fade" />
      </section>

      {/* SECTION 2: 2x2 RICH BENTO FEATURE CARDS */}
      <section id="wisdom-features" className="wisdom-white-section">
        <div className="wisdom-container">
          <div className="text-center max-w-[680px] mx-auto mb-12">
            <h2 className="wisdom-h2">{c.sec2Title}</h2>
            <p className="wisdom-lead">{c.sec2Lead}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Card 1 */}
            <article className="wisdom-bento-card">
              <div className="text-center max-w-[440px] mx-auto mb-6">
                <h3 className="text-[22px] font-bold text-[#1A1B1C] tracking-tight">
                  {c.card1Title}
                </h3>
                <p className="mt-2 text-sm text-[#5A6573] leading-relaxed">{c.card1Desc}</p>
              </div>
              <div className="wisdom-orbit">
                <div className="wisdom-orbit-ring" style={{ width: 170, height: 170 }} />
                <div className="wisdom-orbit-ring" style={{ width: 270, height: 270 }} />
                <div className="wisdom-cursor-tag">Alisher · #1</div>
                <div className="wisdom-avatar-node" style={{ top: 24, right: '12%' }}>
                  <span className="wisdom-avatar-circle" style={{ background: '#7C3AED' }}>
                    AZ
                  </span>
                  <span>Aziza · 96%</span>
                </div>
                <div className="wisdom-avatar-node" style={{ bottom: 34, left: '8%' }}>
                  <span className="wisdom-avatar-circle" style={{ background: '#0EA5E9' }}>
                    JK
                  </span>
                  <span>Jasur · 92%</span>
                </div>
                <div className="wisdom-avatar-node" style={{ bottom: 26, right: '8%' }}>
                  <span className="wisdom-avatar-circle" style={{ background: '#12B76A' }}>
                    MR
                  </span>
                  <span>Madina · 94%</span>
                </div>
                <div className="wisdom-orbit-core">
                  <svg width="32" height="32" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                    <rect x="10" y="14" width="44" height="7" rx="3.5" fill="#FFFFFF" />
                    <rect x="10" y="28" width="32" height="7" rx="3.5" fill="#FFFFFF" />
                    <rect x="10" y="42" width="22" height="7" rx="3.5" fill="#B9E6FE" />
                  </svg>
                </div>
              </div>
            </article>

            {/* Card 2 */}
            <article className="wisdom-bento-card">
              <div className="text-center max-w-[440px] mx-auto mb-6">
                <h3 className="text-[22px] font-bold text-[#1A1B1C] tracking-tight">
                  {c.card2Title}
                </h3>
                <p className="mt-2 text-sm text-[#5A6573] leading-relaxed">{c.card2Desc}</p>
              </div>
              <div className="h-[276px] flex flex-col items-center justify-center gap-4 pb-4">
                <div className="wisdom-node-card w-[84%] flex items-center justify-between gap-2.5">
                  <div>
                    <div className="text-[13.5px] font-bold text-[#1A1B1C]">
                      Guruh Roʻyxati · 204-guruh
                    </div>
                    <div className="text-xs text-[#667085] mt-0.5">
                      32 nafar talaba faol qatnashmoqda
                    </div>
                  </div>
                  <span className="wisdom-pill-ok font-mono-tabular">+94%</span>
                </div>
                <div
                  className="h-5"
                  style={{ width: 2, borderLeft: '2px dashed #0064EB' }}
                  aria-hidden="true"
                />
                <div className="wisdom-node-card w-[92%] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-9 h-9 rounded-[10px] grid place-items-center shrink-0"
                        style={{ background: '#0064EB' }}
                      >
                        <svg width="18" height="18" viewBox="0 0 64 64" fill="none">
                          <rect x="10" y="14" width="44" height="7" rx="3.5" fill="#FFFFFF" />
                          <rect x="10" y="28" width="32" height="7" rx="3.5" fill="#FFFFFF" />
                          <rect x="10" y="42" width="22" height="7" rx="3.5" fill="#B9E6FE" />
                        </svg>
                      </span>
                      <div>
                        <div className="text-sm font-bold text-[#1A1B1C]">CSPU Finals Engine</div>
                        <div className="text-[11.5px] text-[#667085]">
                          OTP · Ochiq mashq · Live Arena
                        </div>
                      </div>
                    </div>
                    <span className="wisdom-pill-ok font-mono-tabular">Real-time</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-[#EAF0F6]">
                    <div>
                      <div className="text-[11px] text-[#667085]">{c.chipPractice}</div>
                      <div className="font-mono-tabular text-lg font-extrabold text-[#1A1B1C]">
                        {publicQuizzes.length > 0 ? `${publicQuizzes.length} fan` : '1 450+'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#667085]">{c.navVerify}</div>
                      <div className="font-mono-tabular text-lg font-extrabold text-[#0064EB]">
                        QR 2026
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            {/* Card 3 */}
            <article className="wisdom-bento-card">
              <div className="text-center max-w-[440px] mx-auto mb-6">
                <h3 className="text-[22px] font-bold text-[#1A1B1C] tracking-tight">
                  {c.card3Title}
                </h3>
                <p className="mt-2 text-sm text-[#5A6573] leading-relaxed">{c.card3Desc}</p>
              </div>
              <div className="relative pt-3 px-1.5 h-[284px] flex items-end justify-center">
                <div className="wisdom-chart-back" />
                <div className="wisdom-chart-front">
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <div>
                      <div className="text-xs font-semibold text-[#667085]">
                        14 kunlik mashq koʻrsatkichi
                      </div>
                      <div className="flex items-baseline gap-2.5 mt-1">
                        <span className="font-mono-tabular text-2xl font-extrabold text-[#1A1B1C]">
                          28 test
                        </span>
                        <span className="text-[13px] font-bold text-[#12B76A]">91% aniqlik</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenProfile}
                      className="px-3 py-1.5 rounded-[10px] border border-[#EAF0F6] bg-white text-xs font-bold text-[#1A1B1C] cursor-pointer hover:border-[#0064EB] hover:text-[#0064EB]"
                    >
                      {c.pillMore}
                    </button>
                  </div>
                  <svg
                    viewBox="0 0 420 130"
                    className="w-full h-auto block"
                    aria-label="Progress chart"
                  >
                    <defs>
                      <linearGradient id="wisdomAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0064EB" stopOpacity="0.3" />
                        <stop offset="100%" stopColor="#0064EB" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    <g stroke="#EEF2F6" strokeWidth="1">
                      <line x1="0" y1="26" x2="420" y2="26" />
                      <line x1="0" y1="62" x2="420" y2="62" />
                      <line x1="0" y1="98" x2="420" y2="98" />
                    </g>
                    <path
                      d="M 0 96 L 35 74 L 70 82 L 105 52 L 140 58 L 175 34 L 210 44 L 245 24 L 280 38 L 315 20 L 350 28 L 385 16 L 420 22 L 420 130 L 0 130 Z"
                      fill="url(#wisdomAreaGrad)"
                    />
                    <path
                      d="M 0 96 L 35 74 L 70 82 L 105 52 L 140 58 L 175 34 L 210 44 L 245 24 L 280 38 L 315 20 L 350 28 L 385 16 L 420 22"
                      fill="none"
                      stroke="#0064EB"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="385" cy="16" r="5" fill="#0064EB" stroke="#FFFFFF" strokeWidth="2.5" />
                  </svg>
                </div>
              </div>
            </article>

            {/* Card 4 */}
            <article className="wisdom-bento-card">
              <div className="text-center max-w-[440px] mx-auto mb-6">
                <h3 className="text-[22px] font-bold text-[#1A1B1C] tracking-tight">
                  {c.card4Title}
                </h3>
                <p className="mt-2 text-sm text-[#5A6573] leading-relaxed">{c.card4Desc}</p>
              </div>
              <div className="wisdom-book-stage">
                <div
                  className="wisdom-book-float"
                  style={{ left: '14%', top: 52, transform: 'rotate(-7deg)', width: 120 }}
                >
                  <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-[#E0F2FE] w-4/5" />
                    <div className="h-2 rounded-full bg-[#E0F2FE] w-2/3" />
                    <div className="h-2 rounded-full bg-[#B9E6FE] w-11/12" />
                  </div>
                </div>
                <div className="wisdom-book-3d">
                  <span className="text-[32px] font-extrabold tracking-tight">NKI</span>
                  <span className="font-mono-tabular text-[11px] opacity-90 mt-1">200 SAVOL</span>
                </div>
                <div
                  className="wisdom-book-float"
                  style={{ right: '13%', bottom: 42, transform: 'rotate(5deg)' }}
                >
                  <div className="font-mono-tabular text-xs font-bold text-[#0064EB]">
                    QR VERIFY
                  </div>
                  <div className="text-[11px] text-[#667085] mt-0.5">CSPU-2026</div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* SECTION 3: CENTERED SMARTPHONE SHOWCASE */}
      <section className="wisdom-white-section" style={{ paddingTop: 24 }}>
        <div className="wisdom-container">
          <div className="text-center max-w-[680px] mx-auto mb-12">
            <h2 className="wisdom-h2">{c.sec3Title}</h2>
            <p className="wisdom-lead">{c.sec3Lead}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr_300px] gap-9 lg:gap-6 items-center">
            <div className="grid gap-9">
              <div className="text-center flex flex-col items-center gap-2.5">
                <span className="wisdom-callout-icon" aria-hidden="true">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                  </svg>
                </span>
                <h3 className="text-lg font-bold text-[#1A1B1C]">{c.call1Title}</h3>
                <p className="text-sm text-[#5A6573] leading-relaxed max-w-[260px]">
                  {c.call1Desc}
                </p>
              </div>

              <div className="text-center flex flex-col items-center gap-2.5">
                <span className="wisdom-callout-icon" aria-hidden="true">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <h3 className="text-lg font-bold text-[#1A1B1C]">{c.call2Title}</h3>
                <p className="text-sm text-[#5A6573] leading-relaxed max-w-[260px]">
                  {c.call2Desc}
                </p>
              </div>
            </div>

            {/* Center Interactive Phone */}
            <div className="relative flex justify-center py-4">
              <div className="wisdom-phone-glow" aria-hidden="true" />
              <div className="wisdom-iphone">
                <div className="wisdom-iphone-screen">
                  <div>
                    <div className="w-[92px] h-6 rounded-full bg-[#111317] mx-auto mb-1.5" />
                    <div className="flex items-center justify-between my-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#667085]">CSPU Finals</div>
                        <div className="text-sm font-extrabold text-[#1A1B1C] truncate">
                          {studentProfile?.full_name || 'Aziza Karimova'}
                        </div>
                      </div>
                      <span className="font-mono-tabular px-2.5 py-1 rounded-full bg-white border border-[#EAF0F6] text-[11px] font-bold text-[#0064EB]">
                        {studentProfile?.student_code || '204-01'}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[#F2F4F7]">
                      {(
                        [
                          ['otp', 'OTP'],
                          ['practice', 'Ochiq'],
                          ['live', 'Live'],
                          ['cert', 'QR'],
                        ] as Array<[PhoneTabKey, string]>
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setPhoneTab(k)}
                          className={`wisdom-phone-tab ${phoneTab === k ? 'is-active' : ''}`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="mt-4 bg-white border border-[#EAF0F6] rounded-[20px] p-4 shadow-[0_10px_26px_rgba(16,40,80,0.07)]">
                      {phoneTab === 'otp' && (
                        <>
                          <div className="font-mono-tabular text-[11px] font-bold text-[#0064EB]">
                            OTP IMTIHON NATIJASI
                          </div>
                          <div className="text-lg font-extrabold text-[#1A1B1C] mt-1.5">
                            Nutq koʻnikmalari (NKI)
                          </div>
                          <div className="flex items-baseline gap-2 mt-3">
                            <span className="font-mono-tabular text-3xl font-extrabold text-[#0064EB]">
                              94%
                            </span>
                            <span className="text-xs font-bold text-[#12B76A]">28 / 30</span>
                          </div>
                          <div className="mt-3.5 h-2 rounded-full bg-[#EEF2F6] overflow-hidden">
                            <div className="w-[94%] h-full bg-[#0064EB] rounded-full" />
                          </div>
                        </>
                      )}
                      {phoneTab === 'practice' && (
                        <>
                          <div className="font-mono-tabular text-[11px] font-bold text-[#027A48]">
                            OCHIQ MASHQ TARIXI
                          </div>
                          <div className="text-lg font-extrabold text-[#1A1B1C] mt-1.5">
                            {publicQuizzes[0]?.title || 'Pedagogika · 30 savol'}
                          </div>
                          <div className="font-mono-tabular text-3xl font-extrabold text-[#027A48] mt-3">
                            28 test
                          </div>
                          <div className="mt-2 text-xs text-[#5A6573]">
                            Oxirgi 14 kunlik faollik pufakchalari saqlangan.
                          </div>
                        </>
                      )}
                      {phoneTab === 'live' && (
                        <>
                          <div className="font-mono-tabular text-[11px] font-bold text-[#4B2A9E]">
                            LIVE ARENA REYTINGI
                          </div>
                          <div className="text-lg font-extrabold text-[#1A1B1C] mt-1.5">
                            1-oʻrin · 34 ishtirokchi
                          </div>
                          <div className="font-mono-tabular text-3xl font-extrabold text-[#4B2A9E] mt-3">
                            4 820 ball
                          </div>
                          <div className="mt-2 text-xs font-bold text-[#12B76A]">
                            Ketma-ket 8 ta toʻgʻri javob
                          </div>
                        </>
                      )}
                      {phoneTab === 'cert' && (
                        <>
                          <div className="font-mono-tabular text-[11px] font-bold text-[#0064EB]">
                            TASDIQLANGAN SERTIFIKAT
                          </div>
                          <div className="text-lg font-extrabold text-[#1A1B1C] mt-1.5">
                            CSPU-2026-0842
                          </div>
                          <div className="mt-2.5 px-3 py-2 rounded-xl bg-[#ECFDF3] text-[#027A48] text-xs font-bold">
                            QR orqali haqiqiyligi tasdiqlangan
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="wisdom-btn-blue w-full text-[13px]"
                  >
                    {c.openCabinetBtn}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid gap-9">
              <div className="text-center flex flex-col items-center gap-2.5">
                <span className="wisdom-callout-icon" aria-hidden="true">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M13 2 4.5 13h6.5L10 22l9.5-11h-6.5L13 2Z" />
                  </svg>
                </span>
                <h3 className="text-lg font-bold text-[#1A1B1C]">{c.call3Title}</h3>
                <p className="text-sm text-[#5A6573] leading-relaxed max-w-[260px]">
                  {c.call3Desc}
                </p>
              </div>

              <div className="text-center flex flex-col items-center gap-2.5">
                <span className="wisdom-callout-icon" aria-hidden="true">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </span>
                <h3 className="text-lg font-bold text-[#1A1B1C]">{c.call4Title}</h3>
                <p className="text-sm text-[#5A6573] leading-relaxed max-w-[260px]">
                  {c.call4Desc}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: 3 SELECTABLE VIOLET/WHITE MODE CARDS OVER SKY */}
      <section className="wisdom-sky-band py-24">
        <div className="wisdom-clouds" aria-hidden="true">
          <div
            className="wisdom-cloud-puff"
            style={{ width: 460, height: 210, top: 40, left: -60 }}
          />
          <div
            className="wisdom-cloud-puff"
            style={{ width: 460, height: 210, bottom: 50, right: -60 }}
          />
        </div>

        <div className="wisdom-container wisdom-sky-content">
          <div className="text-center max-w-[680px] mx-auto mb-14">
            <h2 className="wisdom-h2 wisdom-h2--white">{c.sec4Title}</h2>
            <p className="wisdom-lead wisdom-lead--white">{c.sec4Lead}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {(
              [
                {
                  key: 'practice' as const,
                  badge: 'OTP-siz · Cheksiz',
                  title: c.chipPractice,
                  sub: 'Mustaqil tayyorgarlik',
                  strike: 'Roʻyxatdan oʻtish shart',
                  main: 'Bepul · 0 soniya',
                  perks: [
                    'Tez (15), Imtihon (30) va Marafon rejimlari',
                    'Xato savollarni alohida qayta ishlash',
                    '14 kunlik shaxsiy faollik statistikasi',
                  ],
                  cta: 'Mashqni boshlash',
                  onCta: onOpenAllPractice,
                },
                {
                  key: 'otp' as const,
                  badge: 'Guruh nazorati',
                  title: c.chipOtp,
                  sub: 'Rasmiy yakuniy sinov',
                  strike: 'Qogʻozda tekshirish',
                  main: 'Real-time baho',
                  perks: [
                    'Bir martalik xavfsiz guruh OTP kodi',
                    'Sinxron yoki mustaqil taymer rejimi',
                    'Avtomatik reyting va CSV eksport',
                  ],
                  cta: 'OTP kod kiritish',
                  onCta: () => openOtpModal(),
                },
                {
                  key: 'arena' as const,
                  badge: 'Eng ommabop',
                  title: c.chipArena,
                  sub: '30+ talabalik jonli oʻyin',
                  strike: 'Oddiy savol-javob',
                  main: '6 xonali PIN',
                  perks: [
                    'Proyektor ekrani, QR kod va musiqa',
                    '2x balli raundlar va 20 ta qahramon',
                    'Yakuniy 3D podium va batafsil tahlil',
                  ],
                  cta: 'Oʻyinga qoʻshilish',
                  onCta: () => onOpenLiveArena(),
                },
              ] as const
            ).map((card) => {
              const active = selectedCard === card.key;
              return (
                <div
                  key={card.key}
                  role="button"
                  tabIndex={0}
                  aria-pressed={active}
                  onClick={() => setSelectedCard(card.key)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCard(card.key);
                    }
                  }}
                  className={`wisdom-mode-card ${active ? 'is-active' : ''}`}
                >
                  <span className="wisdom-float-badge">{card.badge}</span>
                  <div>
                    <div className="flex items-center justify-between gap-2.5">
                      <div>
                        <h3 className="text-[21px] font-extrabold">{card.title}</h3>
                        <div className="text-[13px] opacity-80 mt-0.5">{card.sub}</div>
                      </div>
                      <span className="wisdom-mode-radio">
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      </span>
                    </div>

                    <div className="my-5">
                      <div className="wisdom-mode-strike">{card.strike}</div>
                      <div className="wisdom-mode-price">{card.main}</div>
                    </div>

                    <ul
                      className={`space-y-2 text-[13.5px] ${
                        active ? 'text-white/90' : 'text-[#5A6573]'
                      }`}
                    >
                      {card.perks.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      card.onCta();
                    }}
                    className="wisdom-mode-cta"
                  >
                    {card.cta}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="wisdom-sky-fade" />
      </section>

      {/* SECTION 5: CRYSTAL EMBLEM + 5 HIGHLIGHTS */}
      <section className="wisdom-white-section">
        <div className="wisdom-container">
          <div className="text-center max-w-[680px] mx-auto mb-12">
            <div className="wisdom-crystal" aria-hidden="true">
              <svg
                width="34"
                height="34"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2Z" />
              </svg>
            </div>
            <h2 className="wisdom-h2">{c.sec5Title}</h2>
            <p className="wisdom-lead">{c.sec5Lead}</p>
          </div>

          <div className="max-w-[920px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-5">
            <article className="wisdom-highlight-card space-y-3">
              <span
                className="w-11 h-11 rounded-[14px] grid place-items-center"
                style={{ background: '#EAF3FF', color: '#0064EB' }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                </svg>
              </span>
              <h3 className="text-lg font-bold text-[#1A1B1C]">Reklamasiz va xavfsiz</h3>
              <p className="text-sm text-[#5A6573] leading-relaxed">
                Hech qanday chalgʻituvchi reklamalar yoʻq. HTTPS himoyasi, Google Sign-In va ruxsat
                etilgan admin nazorati.
              </p>
            </article>

            <article className="wisdom-highlight-card space-y-3">
              <span
                className="w-11 h-11 rounded-[14px] grid place-items-center"
                style={{ background: '#FFF3E6', color: '#E57A00' }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M6 9V2h12v7" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="8" />
                </svg>
              </span>
              <h3 className="text-lg font-bold text-[#1A1B1C]">A4 bosma imtihon generatori</h3>
              <p className="text-sm text-[#5A6573] leading-relaxed">
                30 ta savolli bir nechta variant va alohida javoblar kalitini A4 formatida bir
                bosishda chop eting.
              </p>
            </article>

            <article className="wisdom-highlight-card space-y-3">
              <span
                className="w-11 h-11 rounded-[14px] grid place-items-center"
                style={{ background: '#ECFDF3', color: '#027A48' }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <h3 className="text-lg font-bold text-[#1A1B1C]">QR sertifikatlar tekshiruvi</h3>
              <p className="text-sm text-[#5A6573] leading-relaxed">
                Har bir sertifikat noyob seriya raqami va /verify sahifasida tekshiriladigan haqiqiy
                QR kod bilan beriladi.
              </p>
            </article>

            <article className="wisdom-highlight-card space-y-3">
              <span
                className="w-11 h-11 rounded-[14px] grid place-items-center"
                style={{ background: '#F4EBFF', color: '#6D28D9' }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 8v13H3V8" />
                  <path d="M1 3h22v5H1z" />
                  <path d="M10 12h4" />
                </svg>
              </span>
              <h3 className="text-lg font-bold text-[#1A1B1C]">Savollar bankini arxivlash</h3>
              <p className="text-sm text-[#5A6573] leading-relaxed">
                Fan savollari yangilanganda eski bazani oʻchirmasdan arxivlang va bir bosishda toza
                yangi versiya yarating.
              </p>
            </article>

            <article className="wisdom-highlight-card md:col-span-2 flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-[580px]">
                <h3 className="text-[19px] font-extrabold text-[#1A1B1C]">
                  Oʻqituvchilar uchun aqlli Admin Panel
                </h3>
                <p className="text-sm text-[#5A6573] leading-relaxed mt-1.5">
                  Discord 1 bosishda kirish tasdiqlashi, ishonchli qurilmalar, sinfxona rejimi,
                  talabalar katalogi va Excel/CSV tahlil eksporti bitta panelda.
                </p>
              </div>
              <button type="button" onClick={onOpenContact} className="wisdom-btn-outline">
                {c.ctaBtn}
              </button>
            </article>
          </div>
        </div>
      </section>

      {/* SECTION 6: CROSS-DEVICE GLASSMORPHIC CARDS */}
      <section className="wisdom-sky-band py-24">
        <div className="wisdom-clouds" aria-hidden="true">
          <div
            className="wisdom-cloud-puff"
            style={{ width: 520, height: 220, top: 30, right: -80 }}
          />
          <div
            className="wisdom-cloud-puff"
            style={{ width: 460, height: 200, bottom: 40, left: -60 }}
          />
        </div>

        <div className="wisdom-container wisdom-sky-content">
          <div className="text-center max-w-[680px] mx-auto mb-12">
            <h2 className="wisdom-h2 wisdom-h2--white">{c.sec6Title}</h2>
            <p className="wisdom-lead wisdom-lead--white">{c.sec6Lead}</p>
          </div>

          <div className="max-w-[920px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            <article className="wisdom-glass-device">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-[10px] bg-white text-[#0064EB] grid place-items-center">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="2" y="3" width="20" height="14" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                  </svg>
                </span>
                <h3 className="text-lg font-extrabold text-[#1A1B1C]">Web va Proyektor</h3>
              </div>

              <div className="wisdom-device-preview">
                <div className="flex items-center justify-between pb-3 border-b border-[#EAF0F6]">
                  <span className="font-mono-tabular text-[11px] font-bold text-[#0064EB]">
                    CSPU FINALS · WEB
                  </span>
                  <span className="wisdom-pill-ok font-mono-tabular">Jonli sinxron</span>
                </div>
                <div className="mt-4 space-y-2.5">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] text-[13px] font-bold text-[#1A1B1C]">
                    {publicQuizzes[0]?.title || 'Nutq koʻnikmalari integratsiyasi · 200 savol'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-3 rounded-xl bg-[#EAF3FF] text-xs font-bold text-[#0064EB]">
                      A) Present Perfect
                    </div>
                    <div className="p-3 rounded-xl bg-[#F2F4F7] text-xs font-semibold text-[#5A6573]">
                      B) Past Simple
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openOtpModal()}
                  className="wisdom-btn-outline"
                >
                  {c.navOtp}
                </button>
                <button
                  type="button"
                  onClick={onOpenAllPractice}
                  className="wisdom-btn-outline"
                >
                  {c.navPractice}
                </button>
              </div>
            </article>

            <article className="wisdom-glass-device">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[#0064EB] text-white grid place-items-center">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <h3 className="text-lg font-extrabold text-[#1A1B1C]">Mobil va Kabinet</h3>
              </div>

              <div className="wisdom-device-preview text-center">
                <div
                  className="w-11 h-11 rounded-full text-white font-extrabold grid place-items-center mx-auto"
                  style={{ background: 'linear-gradient(145deg, #40A6DB, #0064EB)' }}
                >
                  {(studentProfile?.full_name || 'AK').slice(0, 2).toUpperCase()}
                </div>
                <div className="text-[15px] font-extrabold text-[#1A1B1C] mt-2.5">
                  {studentProfile?.full_name || 'Aziza Karimova'}
                </div>
                <div className="font-mono-tabular text-[11.5px] text-[#667085] mt-0.5">
                  ID: {studentProfile?.student_code || '204-01'}
                </div>
                <div className="grid grid-cols-3 gap-2 mt-4">
                  <div className="py-2.5 px-1.5 rounded-xl bg-[#F8FAFC]">
                    <div className="font-mono-tabular text-base font-extrabold text-[#0064EB]">
                      12
                    </div>
                    <div className="text-[10.5px] text-[#667085]">OTP</div>
                  </div>
                  <div className="py-2.5 px-1.5 rounded-xl bg-[#F8FAFC]">
                    <div className="font-mono-tabular text-base font-extrabold text-[#12B76A]">
                      28
                    </div>
                    <div className="text-[10.5px] text-[#667085]">Ochiq</div>
                  </div>
                  <div className="py-2.5 px-1.5 rounded-xl bg-[#F8FAFC]">
                    <div className="font-mono-tabular text-base font-extrabold text-[#4B2A9E]">
                      3
                    </div>
                    <div className="text-[10.5px] text-[#667085]">QR</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" onClick={onOpenProfile} className="wisdom-btn-outline">
                  {t.studentProfile.navLabel}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLiveArena()}
                  className="wisdom-btn-outline"
                >
                  {c.navArena}
                </button>
              </div>
            </article>
          </div>
        </div>

        <div className="wisdom-sky-fade" />
      </section>

      {/* SECTION 7: SIGNATURE NOTCHED SKY CONTACT BANNER */}
      <section className="relative bg-white pt-6">
        <div className="wisdom-sky-band py-28 text-center">
          <svg
            className="wisdom-top-notch"
            viewBox="0 0 360 36"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 0 H360 L334 26 C328 32 320 36 310 36 H50 C40 36 32 32 26 26 Z"
              fill="#FFFFFF"
            />
          </svg>

          <div className="wisdom-clouds" aria-hidden="true">
            <div
              className="wisdom-cloud-puff"
              style={{ width: 520, height: 210, bottom: 20, left: -40 }}
            />
            <div
              className="wisdom-cloud-puff"
              style={{ width: 560, height: 220, bottom: 10, right: -60 }}
            />
          </div>

          <div className="wisdom-container wisdom-sky-content">
            <h2 className="wisdom-h2 wisdom-h2--white max-w-[540px] mx-auto">
              {c.ctaTitleTop}
              <br />
              {c.ctaTitleBottom}
            </h2>
            <p className="wisdom-lead wisdom-lead--white max-w-[520px] mx-auto mt-4 mb-7">
              {c.ctaLead}
            </p>
            <button
              type="button"
              onClick={onOpenContact}
              className="wisdom-btn-blue px-8 py-3.5 text-[15px]"
            >
              {c.ctaBtn}
            </button>
          </div>

          <div className="wisdom-sky-fade" />
        </div>
      </section>

      {/* SECTION 8: CLEAN 3-COLUMN WHITE FOOTER */}
      <footer className="bg-white pt-14 pb-9 border-t border-[#EAF0F6]">
        <div className="wisdom-container">
          <div className="grid grid-cols-1 md:grid-cols-[1.5fr_1fr_1fr] gap-9">
            <div>
              <button
                type="button"
                onClick={onOpenMainHome}
                className="wisdom-brand"
                style={{ color: '#1A1B1C' }}
              >
                <span
                  className="wisdom-brand-logo"
                  style={{ background: '#0064EB', border: 'none' }}
                >
                  <svg width="20" height="20" viewBox="0 0 64 64" fill="none">
                    <rect x="10" y="14" width="44" height="7" rx="3.5" fill="#FFFFFF" />
                    <rect x="10" y="28" width="32" height="7" rx="3.5" fill="#FFFFFF" />
                    <rect x="10" y="42" width="22" height="7" rx="3.5" fill="#B9E6FE" />
                  </svg>
                </span>
                <span className="wisdom-brand-text" style={{ color: '#1A1B1C' }}>
                  CSPU Finals
                </span>
              </button>
              <p className="text-sm text-[#5A6573] leading-relaxed max-w-[300px] mt-3">
                {t.home.footerInst}
              </p>
              <div className="flex gap-2.5 mt-4">
                <a
                  href="mailto:diyorbeksultanov.ss@gmail.com"
                  className="wisdom-social-circle"
                  aria-label="Email"
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="3" y="5" width="18" height="14" rx="2.5" />
                    <path d="m4 7 8 6 8-6" />
                  </svg>
                </a>
                <a
                  href="https://github.com/ss-diyor"
                  target="_blank"
                  rel="noreferrer"
                  className="wisdom-social-circle"
                  aria-label="GitHub"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.54 2.87 8.39 6.84 9.75.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.37-2.22-.26-4.55-1.14-4.55-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.35 9.35 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
                  </svg>
                </a>
                <a
                  href="https://diyorsultanov.uz"
                  target="_blank"
                  rel="noreferrer"
                  className="wisdom-social-circle"
                  aria-label="Website"
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
                  </svg>
                </a>
              </div>
            </div>

            <div>
              <div className="text-sm font-extrabold text-[#1A1B1C] mb-3.5">CSPU Finals</div>
              <ul className="space-y-2.5 text-sm text-[#5A6573]">
                <li>
                  <button
                    type="button"
                    onClick={onOpenMainHome}
                    className="bg-transparent p-0 text-[#5A6573] hover:text-[#0064EB] cursor-pointer"
                  >
                    {c.mainHomeLink}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openOtpModal()}
                    className="bg-transparent p-0 text-[#5A6573] hover:text-[#0064EB] cursor-pointer"
                  >
                    {c.navOtp}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenAllPractice}
                    className="bg-transparent p-0 text-[#5A6573] hover:text-[#0064EB] cursor-pointer"
                  >
                    {c.navPractice}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLiveArena()}
                    className="bg-transparent p-0 text-[#5A6573] hover:text-[#0064EB] cursor-pointer"
                  >
                    {c.navArena}
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-sm font-extrabold text-[#1A1B1C] mb-3.5">Maʼlumot</div>
              <ul className="space-y-2.5 text-sm text-[#5A6573]">
                <li>
                  <button
                    type="button"
                    onClick={onOpenContact}
                    className="bg-transparent p-0 text-[#5A6573] hover:text-[#0064EB] cursor-pointer"
                  >
                    {t.home.footerContact}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenVerify}
                    className="bg-transparent p-0 text-[#5A6573] hover:text-[#0064EB] cursor-pointer"
                  >
                    {c.navVerify}
                  </button>
                </li>
                <li>
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenPrivacy();
                    }}
                    className="text-[#5A6573] hover:text-[#0064EB]"
                  >
                    {t.home.footerPrivacy}
                  </a>
                </li>
                <li>
                  <a
                    href="/terms"
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenTerms();
                    }}
                    className="text-[#5A6573] hover:text-[#0064EB]"
                  >
                    {t.home.footerTerms}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-5 border-t border-[#EAF0F6] text-center text-xs text-[#667085]">
            &copy; 2026 CSPU Finals &middot; {t.home.footerInst}
          </div>
        </div>
      </footer>

      {/* REAL OTP JOIN MODAL */}
      {otpModalOpen && (
        <div
          className="wisdom-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="backup-otp-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOtpModalOpen(false);
          }}
        >
          <div className="wisdom-modal-card">
            <button
              type="button"
              onClick={() => setOtpModalOpen(false)}
              aria-label={t.app.close}
              className="absolute top-4 right-4 w-8 h-8 rounded-full border border-[#EAF0F6] bg-[#F2F4F7] text-[#5A6573] grid place-items-center cursor-pointer"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>

            <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[#0064EB]">
              {t.app.studentPortal}
            </div>
            <h3 id="backup-otp-title" className="text-[22px] font-extrabold text-[#1A1B1C] mt-1">
              {t.join.heading}
            </h3>
            <p className="text-[13.5px] text-[#5A6573] mt-1.5 leading-relaxed">{t.join.lead}</p>

            <form onSubmit={(e) => void handleOtpSubmit(e)} className="mt-5 space-y-3.5">
              <div>
                <label
                  htmlFor="backup-otp-code"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#5A6573] mb-1.5"
                >
                  {t.join.otpLabel}
                </label>
                <input
                  ref={otpInputRef}
                  id="backup-otp-code"
                  type="text"
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeOtpInput(e.target.value))}
                  placeholder={t.join.otpPlaceholder}
                  className="wisdom-modal-input font-mono-tabular text-lg font-bold tracking-widest uppercase"
                />
              </div>

              <div>
                <label
                  htmlFor="backup-otp-name"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#5A6573] mb-1.5"
                >
                  {t.join.nameLabel}
                </label>
                <input
                  id="backup-otp-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t.join.namePlaceholder}
                  className="wisdom-modal-input"
                />
              </div>

              <div>
                <label
                  htmlFor="backup-otp-id"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#5A6573] mb-1.5"
                >
                  {t.join.studentIdLabel}{' '}
                  <span className="normal-case font-normal text-[#667085]">({t.app.optional})</span>
                </label>
                <input
                  id="backup-otp-id"
                  type="text"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  placeholder={t.join.studentIdPlaceholder}
                  className="wisdom-modal-input"
                />
              </div>

              {otpError && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF3F2] text-[#B42318] px-3.5 py-2.5 text-xs font-semibold"
                >
                  {otpError}
                </div>
              )}

              <button
                type="submit"
                disabled={otpLoading || cooldownSec > 0}
                className="wisdom-btn-blue w-full py-3.5 text-sm"
              >
                {otpLoading
                  ? t.join.joining
                  : cooldownSec > 0
                    ? `${t.join.submit} (${cooldownSec} ${t.app.secondsShort})`
                    : t.join.submit}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
