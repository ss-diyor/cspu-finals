import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type { Locale } from '../types/quiz';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';

export type EcosystemModuleKey = 'otp' | 'practice' | 'arena' | 'profile';

interface EcosystemModuleSpec {
  key: EcosystemModuleKey;
  code: string;
  badge: string;
  tileTitle: string;
  tileShort: string;
  inspectorTitle: string;
  inspectorDesc: string;
  rows: Array<[string, string]>;
  cta: string;
  tone: 'accent' | 'green' | 'amber' | 'navy';
}

interface EcosystemLocalePack {
  eyebrow: string;
  title: string;
  viewIso: string;
  viewFlat: string;
  modules: Record<EcosystemModuleKey, EcosystemModuleSpec>;
}

function getEcosystemCopy(locale: Locale, publicQuizCount: number): EcosystemLocalePack {
  const quizCountLabel =
    publicQuizCount > 0
      ? locale === 'en'
        ? `${publicQuizCount} open banks`
        : locale === 'ru'
          ? `${publicQuizCount} открытых банков`
          : `${publicQuizCount} ta ochiq fan`
      : locale === 'en'
        ? 'No OTP required'
        : locale === 'ru'
          ? 'Без OTP-кода'
          : 'OTP kodsiz';

  if (locale === 'en') {
    return {
      eyebrow: '01 / ISOMETRIC ECOSYSTEM',
      title: 'Four modules. One weightless system.',
      viewIso: '3D Isometric',
      viewFlat: 'Flat View',
      modules: {
        otp: {
          key: 'otp',
          code: 'MOD-01',
          badge: 'MOD-01 · REAL-TIME',
          tileTitle: 'OTP Exam',
          tileShort: 'Synchronized & self-paced group exams',
          inspectorTitle: 'OTP Exam Room',
          inspectorDesc:
            'Enter a one-time group OTP code issued by your instructor to join a synchronized or self-paced examination in seconds with real-time grading.',
          rows: [
            ['Modes', 'Sync / Self-Paced'],
            ['Access', 'Passwordless · OTP Code'],
            ['Analytics', 'Instant leaderboard & export'],
          ],
          cta: 'Enter with OTP',
          tone: 'accent',
        },
        practice: {
          key: 'practice',
          code: 'MOD-02',
          badge: 'MOD-02 · NO OTP',
          tileTitle: 'Open Practice',
          tileShort: 'Free study banks & smart presets',
          inspectorTitle: 'Open Subject Practice',
          inspectorDesc:
            'Pick any question range (e.g. 1–50 or 1–200), launch 1-tap Quick, Exam, or Marathon presets, retry missed items, and review explanations freely.',
          rows: [
            ['Available', quizCountLabel],
            ['Presets', 'Quick · Exam · Full Bank'],
            ['Review', 'Retry missed & explanations'],
          ],
          cta: 'Open Subject Tests',
          tone: 'green',
        },
        arena: {
          key: 'arena',
          code: 'MOD-03',
          badge: 'MOD-03 · 30+ PLAYERS',
          tileTitle: 'Live Arena',
          tileShort: '6-digit PIN, projector & 3D podium',
          inspectorTitle: 'Live Arena (Kahoot)',
          inspectorDesc:
            'Questions display on the classroom projector while students tap colorful answer cards from their phones with streaks, 2x rounds, and a 3D podium.',
          rows: [
            ['Join via', '6-digit PIN or QR code'],
            ['Avatars', '20 characters or custom photo'],
            ['Reports', 'Excel / CSV analytics'],
          ],
          cta: 'Join Live Arena',
          tone: 'amber',
        },
        profile: {
          key: 'profile',
          code: 'MOD-04',
          badge: 'MOD-04 · PASSPORT',
          tileTitle: 'Student Cabinet',
          tileShort: 'Exam history & QR certificates',
          inspectorTitle: 'Student Cabinet & QR',
          inspectorDesc:
            'Sign in with your Student ID / HEMIS code and personal PIN to view OTP exams, Open Practice 14-day liquid bubbles, Live Arena ranks, and verified QR certificates.',
          rows: [
            ['Sections', 'OTP · Practice · Live · Certs'],
            ['Verification', '/verify · QR & Serial'],
            ['Security', 'Hashed personal PIN'],
          ],
          cta: 'Open Student Cabinet',
          tone: 'navy',
        },
      },
    };
  }

  if (locale === 'ru') {
    return {
      eyebrow: '01 / ИЗОМЕТРИЧЕСКАЯ ЭКОСИСТЕМА',
      title: 'Четыре модуля. Одна невесомая система.',
      viewIso: '3D Изометрия',
      viewFlat: 'Плоский вид',
      modules: {
        otp: {
          key: 'otp',
          code: 'MOD-01',
          badge: 'MOD-01 · REAL-TIME',
          tileTitle: 'OTP Экзамен',
          tileShort: 'Синхронное и самостоятельное тестирование',
          inspectorTitle: 'Комната OTP-экзамена',
          inspectorDesc:
            'Введите одноразовый OTP-код преподавателя, чтобы за секунды войти в синхронный или самостоятельный экзамен с мгновенным подсчётом результатов.',
          rows: [
            ['Режимы', 'Синхронный / Самостоятельный'],
            ['Вход', 'Без пароля · OTP-код'],
            ['Аналитика', 'Рейтинг и экспорт ведомости'],
          ],
          cta: 'Войти по OTP',
          tone: 'accent',
        },
        practice: {
          key: 'practice',
          code: 'MOD-02',
          badge: 'MOD-02 · БЕЗ OTP',
          tileTitle: 'Открытый тест',
          tileShort: 'Тренировка без OTP и умные пресеты',
          inspectorTitle: 'Открытые тесты по предметам',
          inspectorDesc:
            'Выбирайте нужный диапазон вопросов, запускайте Быстрый, Экзаменационный или Марафон режим в одно нажатие и повторяйте только ошибки.',
          rows: [
            ['Доступно', quizCountLabel],
            ['Режимы', 'Быстрый · Экзамен · Марафон'],
            ['Разбор', 'Повтор ошибок и пояснения'],
          ],
          cta: 'Перейти к открытым тестам',
          tone: 'green',
        },
        arena: {
          key: 'arena',
          code: 'MOD-03',
          badge: 'MOD-03 · 30+ СТУДЕНТОВ',
          tileTitle: 'Live Arena',
          tileShort: '6-значный PIN, проектор и 3D подиум',
          inspectorTitle: 'Live Arena (Kahoot)',
          inspectorDesc:
            'Вопросы выводятся на экран проектора, студенты отвечают с телефонов в реальном времени — с сериями ответов, раундами 2x и итоговым 3D подиумом.',
          rows: [
            ['Вход', '6-значный PIN или QR-код'],
            ['Аватары', '20 персонажей или фото'],
            ['Отчёты', 'Экспорт Excel / CSV'],
          ],
          cta: 'Войти в Live Arena',
          tone: 'amber',
        },
        profile: {
          key: 'profile',
          code: 'MOD-04',
          badge: 'MOD-04 · ПАСПОРТ',
          tileTitle: 'Кабинет студента',
          tileShort: 'История попыток и QR-сертификаты',
          inspectorTitle: 'Кабинет студента и QR',
          inspectorDesc:
            'Войдите по ID студента / коду HEMIS и личному PIN, чтобы видеть историю OTP-экзаменов, 14-дневные пузыри тренировок, результаты Live Arena и QR-сертификаты.',
          rows: [
            ['Разделы', 'OTP · Тесты · Live · Сертификаты'],
            ['Проверка', '/verify · QR и серийный номер'],
            ['Защита', 'Хэшированный личный PIN'],
          ],
          cta: 'Открыть кабинет студента',
          tone: 'navy',
        },
      },
    };
  }

  return {
    eyebrow: '01 / IZOMETRIK EKOTIZIM',
    title: 'Toʻrt modul. Bitta vaznsiz tizim.',
    viewIso: '3D Izometrik',
    viewFlat: 'Tekis koʻrinish',
    modules: {
      otp: {
        key: 'otp',
        code: 'MOD-01',
        badge: 'MOD-01 · REAL-TIME',
        tileTitle: 'OTP Imtihon',
        tileShort: 'Sinxron va mustaqil guruh nazorati',
        inspectorTitle: 'OTP Imtihon Xonasi',
        inspectorDesc:
          'Oʻqituvchi yaratgan bir martalik OTP kod orqali guruh bilan sinxron yoki mustaqil imtihonga soniyalar ichida kiring. Natijalar real vaqtda hisoblanadi.',
        rows: [
          ['Rejimlar', 'Sinxron / Mustaqil'],
          ['Kirish usuli', 'Parolsiz · OTP kod'],
          ['Tahlil', 'Jonli reyting va CSV eksport'],
        ],
        cta: 'OTP bilan kirish',
        tone: 'accent',
      },
      practice: {
        key: 'practice',
        code: 'MOD-02',
        badge: 'MOD-02 · OTP-SIZ',
        tileTitle: 'Ochiq Mashq',
        tileShort: 'OTP-siz tayyorgarlik va aqlli presetlar',
        inspectorTitle: 'Ochiq Fan Mashqlari',
        inspectorDesc:
          'Tayyor savollar bankidan kerakli oraliqni tanlang, 1 bosishda Tez, Imtihon yoki Marafon rejimida mashq qiling va xato savollarni alohida qayta ishlang.',
        rows: [
          ['Mavjud bazalar', quizCountLabel],
          ['Tezkor rejimlar', 'Tez · Imtihon · Marafon'],
          ['Tahlil', 'Xato savollar va izohlar'],
        ],
        cta: 'Ochiq testlarga oʻtish',
        tone: 'green',
      },
      arena: {
        key: 'arena',
        code: 'MOD-03',
        badge: 'MOD-03 · 30+ TALABA',
        tileTitle: 'Live Arena',
        tileShort: '6 xonali PIN, proyektor va 3D podium',
        inspectorTitle: 'Live Arena (Kahoot)',
        inspectorDesc:
          'Proyektorda jonli savollar va QR kod, talaba telefonida rangli javob tugmalari, ketma-ketlik bonusi, 2x ball va tantanali 3D podium.',
        rows: [
          ['Kirish', '6 xonali PIN yoki QR'],
          ['Avatarlar', '20 qahramon yoki shaxsiy foto'],
          ['Hisobot', 'Excel / CSV reyting eksport'],
        ],
        cta: 'Live Arena ga kirish',
        tone: 'amber',
      },
      profile: {
        key: 'profile',
        code: 'MOD-04',
        badge: 'MOD-04 · PASPORT',
        tileTitle: 'Talaba Kabineti',
        tileShort: 'Natijalar tarixi va QR sertifikatlar',
        inspectorTitle: 'Talaba Kabineti va QR',
        inspectorDesc:
          'Talaba ID / HEMIS kodi va shaxsiy PIN orqali OTP imtihonlar, ochiq mashqlarning 14 kunlik faolligi, Live Arena natijalari hamda rasmiy QR sertifikatlaringizni koʻring.',
        rows: [
          ['Boʻlimlar', 'OTP · Mashq · Live · Sertifikat'],
          ['Tekshiruv', '/verify · QR va seriya kodi'],
          ['Xavfsizlik', 'Xeshlangan shaxsiy PIN'],
        ],
        cta: 'Talaba kabinetini ochish',
        tone: 'navy',
      },
    },
  };
}

const ModuleIcon: React.FC<{ moduleKey: EcosystemModuleKey }> = ({ moduleKey }) => {
  if (moduleKey === 'otp') {
    return (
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
        <path d="M7 12h4" />
        <path d="M15 12h2" />
      </svg>
    );
  }
  if (moduleKey === 'practice') {
    return (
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
        <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
        <path d="m3 12 9 4.5 9-4.5" />
        <path d="m3 16.5 9 4.5 9-4.5" />
      </svg>
    );
  }
  if (moduleKey === 'arena') {
    return (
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
        <path d="M13 2 4.5 13h6.5L10 22l9.5-11h-6.5L13 2Z" />
      </svg>
    );
  }
  return (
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
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
    </svg>
  );
};

interface IsometricEcosystemSectionProps {
  onOpenOtp: () => void;
  onOpenPractice: () => void;
  onOpenLiveArena: () => void;
  onOpenProfile: () => void;
  publicQuizCount: number;
  hideOpenTests?: boolean;
  hideLiveArena?: boolean;
}

export const IsometricEcosystemSection: React.FC<IsometricEcosystemSectionProps> = ({
  onOpenOtp,
  onOpenPractice,
  onOpenLiveArena,
  onOpenProfile,
  publicQuizCount,
  hideOpenTests = false,
  hideLiveArena = false,
}) => {
  const { locale } = useI18n();
  const [viewMode, setViewMode] = useState<'iso' | 'flat'>('iso');
  const [selectedKey, setSelectedKey] = useState<EcosystemModuleKey>('otp');

  const copy = useMemo(
    () => getEcosystemCopy(locale, publicQuizCount),
    [locale, publicQuizCount]
  );

  const visibleModules = useMemo(() => {
    const list: EcosystemModuleSpec[] = [copy.modules.otp];
    if (!hideOpenTests) list.push(copy.modules.practice);
    if (!hideLiveArena) list.push(copy.modules.arena);
    list.push(copy.modules.profile);
    return list;
  }, [copy, hideOpenTests, hideLiveArena]);

  useEffect(() => {
    if (!visibleModules.some((m) => m.key === selectedKey)) {
      setSelectedKey('otp');
    }
  }, [visibleModules, selectedKey]);

  const activeModule =
    visibleModules.find((m) => m.key === selectedKey) ?? visibleModules[0];

  const handleAction = () => {
    if (activeModule.key === 'otp') onOpenOtp();
    else if (activeModule.key === 'practice') onOpenPractice();
    else if (activeModule.key === 'arena') onOpenLiveArena();
    else onOpenProfile();
  };

  return (
    <section className="ag-iso-section rounded-2xl sm:rounded-3xl overflow-hidden">
      {/* Header Bar */}
      <div className="ag-iso-header px-5 sm:px-8 lg:px-10 py-6 sm:py-7 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.12em] text-[#1D3557]">
            {copy.eyebrow}
          </div>
          <h2 className="font-academic text-2xl sm:text-3xl lg:text-[34px] font-bold text-[#181A1F] leading-tight">
            {copy.title}
          </h2>
        </div>

        <div className="hidden md:block shrink-0">
          <LiquidSegmentedControl<'iso' | 'flat'>
            ariaLabel="Projection mode"
            variant="accent"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'iso', label: copy.viewIso },
              { value: 'flat', label: copy.viewFlat },
            ]}
          />
        </div>
      </div>

      {/* Split Isometric Stage + Live Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: 3D Isometric Board */}
        <div className="ag-iso-viewport lg:col-span-7 px-5 sm:px-8 py-8 sm:py-12 flex items-center justify-center">
          <div
            className={`ag-iso-board ${
              viewMode === 'iso' ? 'is-isometric' : 'is-flat'
            } ${visibleModules.length <= 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}
          >
            {visibleModules.map((mod) => {
              const isSelected = mod.key === activeModule.key;
              return (
                <button
                  key={mod.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedKey(mod.key)}
                  onMouseEnter={() => setSelectedKey(mod.key)}
                  onFocus={() => setSelectedKey(mod.key)}
                  className={`ag-iso-tile text-left cursor-pointer ${isSelected ? 'is-selected' : ''}`}
                >
                  <div className={`ag-iso-icon ag-iso-icon--${mod.tone}`}>
                    <ModuleIcon moduleKey={mod.key} />
                  </div>
                  <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-[0.1em] text-[#767D8A]">
                    {mod.code}
                  </div>
                  <div className="font-academic text-base sm:text-[17px] font-bold text-[#181A1F] mt-1 leading-snug">
                    {mod.tileTitle}
                  </div>
                  <div className="text-xs text-[#4E5563] mt-1.5 leading-relaxed">
                    {mod.tileShort}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Live Module Inspector */}
        <aside
          aria-live="polite"
          className="ag-iso-inspector lg:col-span-5 p-6 sm:p-8 lg:p-9 flex flex-col justify-between gap-6"
        >
          <div>
            <span className="ag-iso-badge font-mono-tabular text-[11px] font-bold uppercase tracking-[0.08em]">
              {activeModule.badge}
            </span>
            <h3 className="font-academic text-2xl sm:text-[26px] font-bold text-[#181A1F] mt-3 leading-tight">
              {activeModule.inspectorTitle}
            </h3>
            <p className="text-sm text-[#4E5563] leading-relaxed mt-2.5">
              {activeModule.inspectorDesc}
            </p>

            <div className="mt-5 space-y-2.5">
              {activeModule.rows.map(([label, value]) => (
                <div
                  key={label}
                  className="ag-iso-spec-row flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-xs sm:text-[13px]"
                >
                  <span className="text-[#767D8A] font-semibold">{label}</span>
                  <span className="font-mono-tabular font-bold text-[#181A1F] text-right">
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleAction}
            className="ag-iso-cta w-full py-3.5 px-5 text-sm font-bold cursor-pointer"
          >
            {activeModule.cta}
          </button>
        </aside>
      </div>
    </section>
  );
};
