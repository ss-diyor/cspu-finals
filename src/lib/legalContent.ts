import type { Locale } from '../types/quiz';

export type LegalDocKind = 'privacy' | 'terms';

export interface LegalSection {
  id: string;
  number: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  highlight?: {
    label: string;
    body: string;
  };
}

export interface LegalDocumentData {
  kind: LegalDocKind;
  pageTitle: string;
  eyebrow: string;
  title: string;
  lead: string;
  updatedLabel: string;
  updatedValue: string;
  operatorLabel: string;
  domainLabel: string;
  emailLabel: string;
  tocHeading: string;
  contactCardTitle: string;
  contactCardDesc: string;
  openContactBtn: string;
  backHomeBtn: string;
  switchPrivacyLabel: string;
  switchTermsLabel: string;
  sections: LegalSection[];
}

export const LEGAL_META = {
  platformName: 'CSPU Finals',
  operatorName: 'Diyorbek Sultanov',
  email: 'diyorbeksultanov.ss@gmail.com',
  domain: 'cspu.diyorsultanov.uz',
  siteUrl: 'https://cspu.diyorsultanov.uz',
  websiteUrl: 'https://diyorsultanov.uz',
  websiteLabel: 'diyorsultanov.uz',
  updatedIso: '2026-12-13',
} as const;

const PRIVACY_BY_LOCALE: Record<Locale, LegalDocumentData> = {
  uz: {
    kind: 'privacy',
    pageTitle: 'Maxfiylik siyosati | CSPU Finals',
    eyebrow: 'RASMIY HUJJAT · MAXFIYLIK',
    title: 'Maxfiylik siyosati',
    lead: 'Ushbu Maxfiylik siyosati CSPU Finals akademik test platformasi (cspu.diyorsultanov.uz) foydalanuvchilarining maʼlumotlarini qanday yigʻishi, ishlatishi, himoya qilishi va saqlashini tushuntiradi.',
    updatedLabel: 'Oxirgi yangilanish',
    updatedValue: '13.12.2026',
    operatorLabel: 'Platforma operatori',
    domainLabel: 'Asosiy domen',
    emailLabel: 'Aloqa emaili',
    tocHeading: 'Boʻlimlar',
    contactCardTitle: 'Maʼlumotlar boʻyicha murojaat',
    contactCardDesc:
      'Profilingizni tuzatish, PIN kodni tiklash yoki maʼlumotlarni oʻchirish boʻyicha soʻrovlarni Dispatch Desk (/contact) yoki bevosita email orqali yuborishingiz mumkin.',
    openContactBtn: 'Dispatch Desk (/contact)',
    backHomeBtn: 'Bosh sahifaga qaytish',
    switchPrivacyLabel: 'Maxfiylik siyosati',
    switchTermsLabel: 'Foydalanish shartlari',
    sections: [
      {
        id: 'scope',
        number: '01',
        heading: 'Umumiy qoidalar va qoʻllanish doirasi',
        paragraphs: [
          'CSPU Finals (https://cspu.diyorsultanov.uz) — Chirchiq davlat pedagogika universiteti oʻquv guruhlari, talabalari va oʻqituvchilari uchun moʻljallangan akademik baholash, ochiq mashq testlari, jonli Live Arena oʻyinlari, shaxsiy talaba kabineti hamda QR sertifikatlarni tekshirish platformasidir.',
          'Platforma Diyorbek Sultanov tomonidan texnik boshqariladi. Sayt xizmatlaridan foydalanish orqali siz ushbu Maxfiylik siyosatida bayon etilgan tartibga rozilik bildirasiz.',
        ],
      },
      {
        id: 'collected',
        number: '02',
        heading: 'Qaysi maʼlumotlar yigʻiladi',
        paragraphs: [
          'Biz faqat akademik test jarayoni, natijalarni hisoblash va tizim xavfsizligi uchun zarur boʻlgan eng minimal maʼlumotlarni yigʻamiz:',
        ],
        bullets: [
          'Talaba va test ishtirokchilari: ism-familiya, ixtiyoriy Talaba ID / HEMIS kodi, oʻquv guruhi, shaxsiy kabinet (/profile) uchun kriptografik xeshlangan PIN kod, OTP imtihon va ochiq mashq javoblari, sarflangan vaqt, Live Arena taxallusi va tanlangan avatar, shuningdek berilgan QR sertifikat yozuvlari.',
          'Administratorlar va oʻqituvchilar: tizimga kirish email manzili, ruxsat etilgan adminlar roʻyxati (admin_profiles) bilan tekshirish uchun Google Sign-In orqali olingan asosiy profil maʼlumotlari, ikki bosqichli tasdiqlash (2FA / TOTP) holati, ishonchli qurilma belgilari va audit jurnali yozuvlari.',
          'Murojaat formasi (/contact): yuboruvchi ismi, ixtiyoriy guruh nomi, qayta aloqa manzili va murojaat matni.',
          'Brauzer lokal sozlamalari (localStorage / sessionStorage): tanlangan til (UZ/EN/RU), yorugʻ/qorongʻi mavzu, joriy test sessiyasi tokeni va spamga qarshi kutish vaqti. Reklama kukilari yoki uchinchi tomon kuzatuv piksellari ishlatilmaydi.',
        ],
      },
      {
        id: 'usage',
        number: '03',
        heading: 'Maʼlumotlardan qanday foydalaniladi',
        paragraphs: [
          'Toʻplangan maʼlumotlar faqat quyidagi maqsadlarda qayta ishlanadi:',
        ],
        bullets: [
          'OTP imtihon sessiyalari, ochiq fan testlari va jonli Live Arena oʻyinlarini oʻtkazish hamda baholash;',
          'Talabaning shaxsiy kabinetida (/profile) oʻz tarixi, statistikasi va sertifikatlarini koʻrsatish;',
          'Sertifikatlarning haqiqiyligini /verify sahifasida QR kod yoki seriya raqami orqali tasdiqlash;',
          'Ruxsat etilgan administratorlarni xavfsiz autentifikatsiya qilish, ruxsatsiz kirish urinishlarini aniqlash va bloklash;',
          'Dispatch Desk (/contact) orqali kelgan akademik va texnik savollarga javob berish.',
        ],
      },
      {
        id: 'google-oauth',
        number: '04',
        heading: 'Google orqali kirish va Google API maʼlumotlari',
        paragraphs: [
          'CSPU Finals Admin Panelida ruxsat etilgan administratorlar uchun Google Identity Services / OAuth 2.0 orqali kirish imkoniyati taqdim etiladi.',
          'Google orqali kirishda faqat standart ochiq identifikatsiya doiralari (openid, email, profile) soʻraladi. Ushbu maʼlumotlar faqat foydalanuvchi elektron pochtasini platformaning yopiq adminlar roʻyxati (admin_profiles) bilan solishtirish va sessiyani yaratish uchun ishlatiladi.',
          'Biz foydalanuvchining Gmail xatlari, Google Drive fayllari, kontaktlari, kalendari yoki boshqa shaxsiy Google xizmatlariga hech qanday ruxsat soʻramaymiz va kirmaymiz.',
        ],
        highlight: {
          label: 'Google API Services User Data Policy muvofiqligi',
          body: 'Google API xizmatlaridan olingan har qanday maʼlumotdan foydalanish va uzatish Google API Services User Data Policy talablariga, jumladan Limited Use (cheklangan foydalanish) qoidalariga toʻliq mos keladi.',
        },
      },
      {
        id: 'security',
        number: '05',
        heading: 'Maʼlumotlarni saqlash va xavfsizlik',
        paragraphs: [
          'Barcha maʼlumotlar almashinuvi HTTPS/TLS shifrlash kanali orqali amalga oshiriladi. Maʼlumotlar bazasi Supabase (PostgreSQL) muhitida Row Level Security (RLS) himoya siyosatlari bilan saqlanadi.',
          'Administrator parollari va talabalarning shaxsiy kabinet PIN kodlari hech qachon ochiq matnda saqlanmaydi — faqat kriptografik xesh koʻrinishida tekshiriladi.',
          'Oʻqituvchilar umumiy auditoriya kompyuterlarida ishlaganda Sinfxona rejimi (ephemeral mode) orqali brauzer oynasi yopilishi bilan sessiya tokenlarini avtomatik tozalashi mumkin.',
        ],
      },
      {
        id: 'processors',
        number: '06',
        heading: 'Uchinchi tomon xizmatlari va maʼlumot ulashish',
        paragraphs: [
          'Biz foydalanuvchilar maʼlumotlarini reklama, marketing yoki tijorat maqsadlarida hech qachon sotmaymiz va begona tomonlarga bermaymiz.',
          'Platformaning texnik ishlashi uchun quyidagi ishonchli infratuzilma xizmatlaridan foydalaniladi:',
        ],
        bullets: [
          'Supabase — maʼlumotlar bazasi, real-vaqt sinxronizatsiyasi va autentifikatsiya;',
          'Vercel — veb-ilovaning xavfsiz xostingi va CDN yetkazib berishi;',
          'Google Identity Services — faqat administrator Google orqali kirishni tanlaganda;',
          'Discord Webhook (ixtiyoriy, faqat admin yoqqanda) — imtihon hisobotlari, murojaatlar va admin xavfsizlik ogohlantirishlarini administratorning yopiq serveriga yuborish uchun.',
        ],
      },
      {
        id: 'retention-rights',
        number: '07',
        heading: 'Saqlash muddati va foydalanuvchi huquqlari',
        paragraphs: [
          'Imtihon natijalari, amaliyot tarixi va berilgan sertifikatlar akademik hisobot hamda tasdiqlash maqsadida oʻqituvchi yoki administrator tomonidan arxivlanmaguncha yoki oʻchirilmaguncha saqlanadi.',
          'Siz oʻzingizga tegishli profil maʼlumotlarini koʻrish, xato yozilgan ism yoki guruhni tuzatish, PIN kodni tiklash yoki murojaat yozuvlaringizni oʻchirishni soʻrash huquqiga egasiz. Buning uchun /contact sahifasi yoki quyidagi elektron pochta orqali bogʻlaning.',
        ],
      },
      {
        id: 'updates-contact',
        number: '08',
        heading: 'Oʻzgartirishlar va bogʻlanish',
        paragraphs: [
          'Ushbu Maxfiylik siyosati platformaga yangi imkoniyatlar qoʻshilganda yangilanishi mumkin. Eng soʻnggi tahrir sanasi sahifa yuqorisida koʻrsatiladi.',
          'Savollar va maxfiylik boʻyicha soʻrovlar uchun: Diyorbek Sultanov, elektron pochta: diyorbeksultanov.ss@gmail.com, veb-sahifa: diyorsultanov.uz, yoki sayt ichidagi Dispatch Desk (/contact).',
        ],
      },
    ],
  },

  en: {
    kind: 'privacy',
    pageTitle: 'Privacy Policy | CSPU Finals',
    eyebrow: 'LEGAL DOCUMENT · PRIVACY',
    title: 'Privacy Policy',
    lead: 'This Privacy Policy explains how the CSPU Finals academic assessment platform (cspu.diyorsultanov.uz) collects, uses, protects, and retains information.',
    updatedLabel: 'Last updated',
    updatedValue: 'December 13, 2026',
    operatorLabel: 'Platform operator',
    domainLabel: 'Primary domain',
    emailLabel: 'Contact email',
    tocHeading: 'Contents',
    contactCardTitle: 'Privacy & Data Requests',
    contactCardDesc:
      'To correct your student profile, reset a forgotten PIN, or request deletion of personal data, reach out via Dispatch Desk (/contact) or direct email.',
    openContactBtn: 'Open Dispatch Desk (/contact)',
    backHomeBtn: 'Back to Home',
    switchPrivacyLabel: 'Privacy Policy',
    switchTermsLabel: 'Terms of Service',
    sections: [
      {
        id: 'scope',
        number: '01',
        heading: 'Overview and Scope',
        paragraphs: [
          'CSPU Finals (https://cspu.diyorsultanov.uz) is an academic examination, open practice, Live Arena quiz, student cabinet, and QR certificate verification web platform built for university groups, students, and instructors at Chirchik State Pedagogical University.',
          'The platform is maintained and operated by Diyorbek Sultanov. By accessing or using CSPU Finals, you agree to the practices described in this Privacy Policy.',
        ],
      },
      {
        id: 'collected',
        number: '02',
        heading: 'Information We Collect',
        paragraphs: [
          'We collect only the minimum information required to conduct academic assessments, preserve personal learning history, and keep the platform secure:',
        ],
        bullets: [
          'Students and examinees: display name, optional Student ID / HEMIS code, academic group, cryptographically hashed PIN for the Student Cabinet (/profile), OTP exam answers and scores, Open Practice runs, Live Arena nicknames and avatars, and issued certificate metadata (recipient name, subject, serial number).',
          'Administrators and instructors: email address, basic Google account identity (when signing in with Google), administrator allowlist membership (admin_profiles), two-factor authentication (TOTP) status, trusted device tokens, and administrative audit logs.',
          'Contact form (/contact): sender name, optional academic group, reply contact, and message content.',
          'Local browser storage (localStorage / sessionStorage): language selection (UZ/EN/RU), Light/Dark theme preference, active session tokens, and anti-abuse rate-limit timers. We do not use advertising cookies or third-party behavioral tracking pixels.',
        ],
      },
      {
        id: 'usage',
        number: '03',
        heading: 'How We Use Information',
        paragraphs: [
          'Collected information is used strictly for educational delivery and platform security:',
        ],
        bullets: [
          'Administering timed OTP examinations, open practice quizzes, and Live Arena classroom games;',
          'Displaying personal exam history, analytics, and earned certificates inside the Student Cabinet (/profile);',
          'Verifying issued academic certificates by QR code or serial number at /verify;',
          'Authenticating allowlisted administrators and detecting or blocking unauthorized access attempts;',
          'Responding to student and instructor inquiries submitted through Dispatch Desk (/contact).',
        ],
      },
      {
        id: 'google-oauth',
        number: '04',
        heading: 'Google Sign-In and Google User Data',
        paragraphs: [
          'CSPU Finals offers Sign in with Google (via Google Identity Services / OAuth 2.0) solely for authorized administrators accessing the Admin Panel.',
          'We request only standard basic identity scopes (openid, email, profile) to verify whether the signing-in account is listed in our restricted administrator allowlist (admin_profiles) and establish an authenticated session.',
          'We do not request access to, read, store, or modify Gmail messages, Google Drive files, Contacts, Calendar, or any other Google Workspace user data.',
        ],
        highlight: {
          label: 'Google API Services User Data Policy Compliance',
          body: 'CSPU Finals use and transfer of information received from Google APIs adheres strictly to the Google API Services User Data Policy, including the Limited Use requirements.',
        },
      },
      {
        id: 'security',
        number: '05',
        heading: 'Data Storage and Security',
        paragraphs: [
          'All network traffic is encrypted in transit using HTTPS/TLS. Platform data is stored in Supabase (PostgreSQL) protected by Row Level Security (RLS) policies.',
          'Administrator passwords and Student Cabinet PIN codes are never stored in plain text and are verified exclusively via cryptographic hashes.',
          'Instructors using shared classroom computers can enable Ephemeral Classroom Mode so authentication tokens remain in sessionStorage only and clear automatically when the browser tab closes.',
        ],
      },
      {
        id: 'processors',
        number: '06',
        heading: 'Data Sharing and Infrastructure Providers',
        paragraphs: [
          'We never sell, rent, or share user data with advertisers, data brokers, or unrelated third parties.',
          'To operate the platform reliably, data is processed only by core infrastructure providers:',
        ],
        bullets: [
          'Supabase — managed PostgreSQL database, real-time exam sync, and authentication;',
          'Vercel — web application hosting and global HTTPS delivery;',
          'Google Identity Services — identity verification only when an administrator chooses Sign in with Google;',
          'Discord Webhooks (optional, administrator-configured) — delivering exam summaries, contact notifications, and security alerts to the administrator’s private Discord channels.',
        ],
      },
      {
        id: 'retention-rights',
        number: '07',
        heading: 'Data Retention and Your Rights',
        paragraphs: [
          'Exam submissions, practice statistics, and issued certificates are retained for academic recordkeeping and certificate verification until archived or removed by an authorized administrator.',
          'You may request access to, correction of, PIN reset for, or deletion of your student profile or contact messages at any time by contacting us through /contact or via email.',
        ],
      },
      {
        id: 'updates-contact',
        number: '08',
        heading: 'Policy Updates and Contact Information',
        paragraphs: [
          'We may update this Privacy Policy as platform features evolve. Any revisions take effect when posted on this page with an updated "Last updated" date.',
          'Operator: Diyorbek Sultanov. Email: diyorbeksultanov.ss@gmail.com. Website: diyorsultanov.uz. In-app support: Dispatch Desk (/contact).',
        ],
      },
    ],
  },

  ru: {
    kind: 'privacy',
    pageTitle: 'Политика конфиденциальности | CSPU Finals',
    eyebrow: 'ПРАВОВОЙ ДОКУМЕНТ · КОНФИДЕНЦИАЛЬНОСТЬ',
    title: 'Политика конфиденциальности',
    lead: 'Настоящая Политика конфиденциальности объясняет, какие данные собирает учебная платформа CSPU Finals (cspu.diyorsultanov.uz), как они используются, защищаются и хранятся.',
    updatedLabel: 'Последнее обновление',
    updatedValue: '13.12.2026',
    operatorLabel: 'Оператор платформы',
    domainLabel: 'Основной домен',
    emailLabel: 'Электронная почта',
    tocHeading: 'Разделы',
    contactCardTitle: 'Запросы по персональным данным',
    contactCardDesc:
      'Для исправления данных профиля, сброса PIN-кода или удаления обращений напишите через Dispatch Desk (/contact) или на электронную почту.',
    openContactBtn: 'Открыть Dispatch Desk (/contact)',
    backHomeBtn: 'На главную',
    switchPrivacyLabel: 'Политика конфиденциальности',
    switchTermsLabel: 'Условия использования',
    sections: [
      {
        id: 'scope',
        number: '01',
        heading: 'Общие положения и область действия',
        paragraphs: [
          'CSPU Finals (https://cspu.diyorsultanov.uz) — академическая веб-платформа для проведения OTP-экзаменов, открытых тренировочных тестов, живых игр Live Arena, личного кабинета студента и проверки QR-сертификатов для учебных групп Чирчикского государственного педагогического университета.',
          'Платформа поддерживается и администрируется Диёрбеком Султановым (Diyorbek Sultanov). Используя платформу, вы соглашаетесь с условиями настоящей Политики конфиденциальности.',
        ],
      },
      {
        id: 'collected',
        number: '02',
        heading: 'Какие данные мы собираем',
        paragraphs: [
          'Мы собираем только минимально необходимый объём данных для проведения тестирования, ведения учебной статистики и защиты сервиса:',
        ],
        bullets: [
          'Студенты и участники тестов: имя и фамилия, необязательный ID студента / код HEMIS, учебная группа, криптографически хэшированный PIN-код кабинета (/profile), ответы и баллы в OTP-экзаменах и открытых тестах, никнейм и аватар в Live Arena, а также сведения о выданных сертификатах.',
          'Администраторы и преподаватели: адрес электронной почты, базовые идентификационные данные Google при входе через Google Sign-In, статус в списке разрешённых администраторов (admin_profiles), статус 2FA (TOTP), токены доверенных устройств и журнал аудита.',
          'Форма обратной связи (/contact): имя отправителя, необязательная группа, контакт для ответа и текст сообщения.',
          'Локальное хранилище браузера (localStorage / sessionStorage): выбранный язык (UZ/EN/RU), светлая или тёмная тема, активные токены сессии и таймеры защиты от спама. Рекламные cookie и сторонние трекеры не используются.',
        ],
      },
      {
        id: 'usage',
        number: '03',
        heading: 'Цели использования данных',
        paragraphs: [
          'Собранные сведения используются исключительно для учебного процесса и безопасности платформы:',
        ],
        bullets: [
          'Проведение OTP-экзаменов, открытых тренировок и аудиторных игр Live Arena с подсчётом результатов;',
          'Отображение личной истории попыток, аналитики и сертификатов в кабинете студента (/profile);',
          'Проверка подлинности выданных сертификатов по QR-коду или серийному номеру на странице /verify;',
          'Аутентификация разрешённых администраторов и блокировка несанкционированных попыток входа;',
          'Обработка обращений студентов и преподавателей через Dispatch Desk (/contact).',
        ],
      },
      {
        id: 'google-oauth',
        number: '04',
        heading: 'Вход через Google и данные Google API',
        paragraphs: [
          'Вход через Google (Google Identity Services / OAuth 2.0) используется на платформе CSPU Finals исключительно для авторизации преподавателей и администраторов в панели управления.',
          'Мы запрашиваем только базовые разрешения идентификации (openid, email, profile), чтобы сверить адрес электронной почты с закрытым списком администраторов (admin_profiles) и открыть рабочую сессию.',
          'Платформа не запрашивает и не получает доступ к письмам Gmail, файлам Google Диска, контактам, календарю или другим личным сервисам Google.',
        ],
        highlight: {
          label: 'Соответствие Google API Services User Data Policy',
          body: 'Использование и передача любых данных, полученных через Google API, строго соответствуют политике Google API Services User Data Policy, включая требования ограниченного использования (Limited Use).',
        },
      },
      {
        id: 'security',
        number: '05',
        heading: 'Хранение и защита данных',
        paragraphs: [
          'Весь сетевой обмен защищён шифрованием HTTPS/TLS. Данные хранятся в Supabase (PostgreSQL) с применением политик разграничения доступа на уровне строк (Row Level Security).',
          'Пароли администраторов и PIN-коды студентов никогда не хранятся в открытом виде и проверяются только по криптографическим хэшам.',
          'При работе на общих аудиторных компьютерах администратор может включить режим аудитории (ephemeral mode), при котором токены хранятся только в sessionStorage и удаляются при закрытии вкладки.',
        ],
      },
      {
        id: 'processors',
        number: '06',
        heading: 'Инфраструктурные провайдеры и передача данных',
        paragraphs: [
          'Мы никогда не продаём, не сдаём в аренду и не передаём пользовательские данные рекламным сетям или посторонним лицам.',
          'Для стабильной работы платформы используются только проверенные технические провайдеры:',
        ],
        bullets: [
          'Supabase — база данных PostgreSQL, синхронизация в реальном времени и аутентификация;',
          'Vercel — хостинг веб-приложения и доставка по HTTPS;',
          'Google Identity Services — проверка личности только при выборе администратором входа через Google;',
          'Discord Webhooks (опционально, настраивается администратором) — отправка сводок экзаменов, уведомлений об обращениях и сигналов безопасности в закрытый Discord-сервер администратора.',
        ],
      },
      {
        id: 'retention-rights',
        number: '07',
        heading: 'Сроки хранения и права пользователей',
        paragraphs: [
          'Результаты экзаменов, история тренировок и выданные сертификаты хранятся для учебного учёта и проверки подлинности до их архивации или удаления уполномоченным администратором.',
          'Вы вправе запросить просмотр, исправление данных профиля, сброс PIN-кода или удаление отправленных обращений через /contact или по электронной почте.',
        ],
      },
      {
        id: 'updates-contact',
        number: '08',
        heading: 'Обновления политики и контакты',
        paragraphs: [
          'Политика конфиденциальности может обновляться по мере развития платформы. Актуальная дата редакции всегда указана в верхней части этой страницы.',
          'Оператор: Diyorbek Sultanov. Электронная почта: diyorbeksultanov.ss@gmail.com. Сайт: diyorsultanov.uz. Обратная связь: Dispatch Desk (/contact).',
        ],
      },
    ],
  },
};

const TERMS_BY_LOCALE: Record<Locale, LegalDocumentData> = {
  uz: {
    kind: 'terms',
    pageTitle: 'Foydalanish shartlari | CSPU Finals',
    eyebrow: 'RASMIY HUJJAT · SHARTLAR',
    title: 'Foydalanish shartlari',
    lead: 'Ushbu Foydalanish shartlari CSPU Finals akademik test platformasidan (cspu.diyorsultanov.uz) foydalanish qoidalari, akademik halollik meʼyorlari va tomonlar masʼuliyatini belgilaydi.',
    updatedLabel: 'Oxirgi yangilanish',
    updatedValue: '13.12.2026',
    operatorLabel: 'Platforma operatori',
    domainLabel: 'Asosiy domen',
    emailLabel: 'Aloqa emaili',
    tocHeading: 'Boʻlimlar',
    contactCardTitle: 'Savol yoki shikoyat bormi?',
    contactCardDesc:
      'Imtihon natijalari, sertifikat tekshiruvi yoki platforma qoidalari yuzasidan Dispatch Desk (/contact) yoki elektron pochta orqali murojaat qilishingiz mumkin.',
    openContactBtn: 'Dispatch Desk (/contact)',
    backHomeBtn: 'Bosh sahifaga qaytish',
    switchPrivacyLabel: 'Maxfiylik siyosati',
    switchTermsLabel: 'Foydalanish shartlari',
    sections: [
      {
        id: 'acceptance',
        number: '01',
        heading: 'Shartlarni qabul qilish',
        paragraphs: [
          'CSPU Finals (https://cspu.diyorsultanov.uz) veb-platformasiga kirish, OTP testlarda qatnashish, ochiq mashqlarni bajarish, Live Arena oʻyinlariga qoʻshilish yoki Talaba kabinetidan (/profile) foydalanish orqali siz ushbu Foydalanish shartlari hamda Maxfiylik siyosatiga rozilik bildirasiz.',
        ],
      },
      {
        id: 'purpose',
        number: '02',
        heading: 'Akademik maqsad va foydalanuvchilar',
        paragraphs: [
          'Platforma universitet talabalari, akademik guruhlar va oʻqituvchilar uchun bilimni sinash, mustaqil mashq qilish, interaktiv dars oʻyinlari oʻtkazish va raqamli sertifikatlarni yuritish maqsadida taqdim etiladi.',
          'Foydalanuvchilar platformadan faqat qonuniy va taʼlimiy maqsadlarda foydalanishlari shart.',
        ],
      },
      {
        id: 'accounts',
        number: '03',
        heading: 'Talaba profili va kirish xavfsizligi',
        paragraphs: [
          'Talaba kabinetini (/profile) faollashtirgan yoki ochgan foydalanuvchilar oʻz Talaba ID kodi va shaxsiy PIN kodining maxfiyligini saqlashga masʼuldir.',
          'Haqiqiy ism-familiya va toʻgʻri guruhni koʻrsatish imtihon qaydnomalari hamda sertifikatlarning oʻquv hujjatlari bilan mos kelishi uchun zarur.',
        ],
      },
      {
        id: 'integrity',
        number: '04',
        heading: 'Akademik halollik va taqiqlangan harakatlar',
        paragraphs: [
          'Platformada quyidagi harakatlar qatʼiyan man etiladi:',
        ],
        bullets: [
          'Oʻqituvchi tomonidan berilgan faol OTP imtihon kodlarini begona shaxslarga tarqatish;',
          'Boshqa talaba yoki oʻqituvchi nomidan test topshirish yoxud profil ochish;',
          'Test taymerlarini aylanib oʻtishga urinish, skript/botlar orqali ommaviy soʻrov yuborish yoki tizimning yopiq boʻlimlariga ruxsatsiz kirishga harakat qilish;',
          'Live Arena oʻyinlarida haqoratli taxallus yoki nomaqbul rasmlardan foydalanish (oʻqituvchi bunday ishtirokchini oʻyindan chiqarish yoki rasmini tiklash huquqiga ega).',
        ],
      },
      {
        id: 'certificates',
        number: '05',
        heading: 'Raqamli sertifikatlar va QR tekshiruv',
        paragraphs: [
          'CSPU Finals orqali rasmiylashtirilgan sertifikatlar noyob seriya raqami va /verify sahifasida tekshiriladigan QR kodga ega.',
          'Sertifikat matnini qalbakilashtirish, oʻzgartirish yoki boshqa shaxsga tegishli sertifikatni oʻziniki sifatida taqdim etish taqiqlanadi. Administrator notoʻgʻri yoki qoidabuzarlik bilan olingan sertifikatni bekor qilish huquqiga ega.',
        ],
      },
      {
        id: 'ip',
        number: '06',
        heading: 'Savollar banki va intellektual mulk',
        paragraphs: [
          'Platformaga yuklangan fan testlari, savollar banki va oʻquv materiallariga boʻlgan mualliflik huquqlari tegishli oʻqituvchilar va kafedra mualliflariga tegishli.',
          'Platformaning dasturiy dizayni, tuzilmasi va brend elementlari CSPU Finals (Diyorbek Sultanov) ga tegishli boʻlib, ruxsatsiz tijoriy nusxalash man etiladi.',
        ],
      },
      {
        id: 'availability',
        number: '07',
        heading: 'Xizmat mavjudligi va masʼuliyat chegarasi',
        paragraphs: [
          'Platforma akademik qulaylik uchun «mavjud holatda» (as is) taqdim etiladi. Rejali texnik ishlar, internet uzilishlari yoki brauzer xatolari tufayli vaqtinchalik toʻxtalishlar yuz berishi mumkin.',
          'Rasmiy yakuniy baholar va akademik qarorlar boʻyicha yakuniy vakolat fan oʻqituvchisi va taʼlim muassasasida qoladi.',
        ],
      },
      {
        id: 'changes-contact',
        number: '08',
        heading: 'Shartlarni yangilash, cheklash va aloqa',
        paragraphs: [
          'Maʼmuriyat qoidalarni buzgan profillarni vaqtincha toʻxtatish, eskirgan test banklarini arxivlash va ushbu Foydalanish shartlarini yangilash huquqini oʻzida saqlab qoladi.',
          'Barcha murojaatlar uchun: Diyorbek Sultanov, elektron pochta: diyorbeksultanov.ss@gmail.com, yoki saytdagi Dispatch Desk (/contact).',
        ],
      },
    ],
  },

  en: {
    kind: 'terms',
    pageTitle: 'Terms of Service | CSPU Finals',
    eyebrow: 'LEGAL DOCUMENT · TERMS',
    title: 'Terms of Service',
    lead: 'These Terms of Service govern access to and use of the CSPU Finals academic assessment platform (cspu.diyorsultanov.uz), including OTP exams, Open Practice, Live Arena, Student Profiles, and Certificates.',
    updatedLabel: 'Last updated',
    updatedValue: 'December 13, 2026',
    operatorLabel: 'Platform operator',
    domainLabel: 'Primary domain',
    emailLabel: 'Contact email',
    tocHeading: 'Contents',
    contactCardTitle: 'Questions or Disputes?',
    contactCardDesc:
      'For questions regarding exam rules, certificate verification, or account access, contact us via Dispatch Desk (/contact) or direct email.',
    openContactBtn: 'Open Dispatch Desk (/contact)',
    backHomeBtn: 'Back to Home',
    switchPrivacyLabel: 'Privacy Policy',
    switchTermsLabel: 'Terms of Service',
    sections: [
      {
        id: 'acceptance',
        number: '01',
        heading: 'Acceptance of Terms',
        paragraphs: [
          'By visiting or using CSPU Finals (https://cspu.diyorsultanov.uz) — including OTP exam rooms, open subject practice, Live Arena games, the Student Cabinet (/profile), or certificate verification (/verify) — you agree to these Terms of Service and our Privacy Policy.',
        ],
      },
      {
        id: 'purpose',
        number: '02',
        heading: 'Academic Purpose and Permitted Use',
        paragraphs: [
          'CSPU Finals is provided for university students, instructors, and academic groups to conduct scheduled examinations, self-paced practice, interactive classroom quizzes, progress tracking, and academic recognition.',
          'You agree to use the platform solely for legitimate educational purposes.',
        ],
      },
      {
        id: 'accounts',
        number: '03',
        heading: 'Student Profiles and Account Security',
        paragraphs: [
          'Students who activate or create a Student Cabinet (/profile) are responsible for keeping their Student ID and personal PIN confidential.',
          'Providing an accurate full name and academic group ensures that exam scores and issued certificates correspond accurately to official university records.',
        ],
      },
      {
        id: 'integrity',
        number: '04',
        heading: 'Academic Integrity and Prohibited Conduct',
        paragraphs: [
          'To preserve fair evaluation across all academic groups, users must not:',
        ],
        bullets: [
          'Share active OTP examination codes with unauthorized individuals;',
          'Impersonate another student, examinee, or instructor when taking tests or creating profiles;',
          'Attempt to bypass exam timers, automate submissions with scripts/bots, abuse rate limits, or probe restricted administrative routes;',
          'Use offensive nicknames or inappropriate custom avatars in Live Arena (hosts reserve the right to reset avatars or remove disruptive participants immediately).',
        ],
      },
      {
        id: 'certificates',
        number: '05',
        heading: 'Digital Certificates and QR Verification',
        paragraphs: [
          'Certificates issued via CSPU Finals include a unique serial number and QR verification record accessible at /verify.',
          'Altering, forging, or misrepresenting a certificate is strictly prohibited. Administrators may revoke certificates issued in error or obtained through policy violations.',
        ],
      },
      {
        id: 'ip',
        number: '06',
        heading: 'Question Banks and Intellectual Property',
        paragraphs: [
          'Academic question banks, explanations, and subject materials uploaded to CSPU Finals remain the intellectual property of their respective instructors, departments, or authors.',
          'The CSPU Finals software interface, design system, and branding belong to CSPU Finals / Diyorbek Sultanov and may not be commercially redistributed without permission.',
        ],
      },
      {
        id: 'availability',
        number: '07',
        heading: 'Service Availability and Disclaimer',
        paragraphs: [
          'The platform is provided on an "as is" and "as available" basis for academic convenience. Temporary maintenance windows, connectivity drops, or third-party outages may occasionally occur.',
          'Official course grades and academic evaluations always remain under the final authority of the responsible instructor and educational institution.',
        ],
      },
      {
        id: 'changes-contact',
        number: '08',
        heading: 'Changes, Suspension, and Contact',
        paragraphs: [
          'Administrators may suspend abusive profiles, archive outdated question banks, or update these Terms of Service as features evolve.',
          'Operator: Diyorbek Sultanov. Email: diyorbeksultanov.ss@gmail.com. Website: diyorsultanov.uz. Support desk: /contact.',
        ],
      },
    ],
  },

  ru: {
    kind: 'terms',
    pageTitle: 'Условия использования | CSPU Finals',
    eyebrow: 'ПРАВОВОЙ ДОКУМЕНТ · УСЛОВИЯ',
    title: 'Условия использования',
    lead: 'Настоящие Условия использования регулируют порядок работы с академической платформой CSPU Finals (cspu.diyorsultanov.uz), включая OTP-экзамены, открытые тесты, Live Arena, кабинет студента и сертификаты.',
    updatedLabel: 'Последнее обновление',
    updatedValue: '13.12.2026',
    operatorLabel: 'Оператор платформы',
    domainLabel: 'Основной домен',
    emailLabel: 'Электронная почта',
    tocHeading: 'Разделы',
    contactCardTitle: 'Вопросы или обращения',
    contactCardDesc:
      'По вопросам правил тестирования, проверки сертификатов или доступа к профилю свяжитесь через Dispatch Desk (/contact) или по электронной почте.',
    openContactBtn: 'Открыть Dispatch Desk (/contact)',
    backHomeBtn: 'На главную',
    switchPrivacyLabel: 'Политика конфиденциальности',
    switchTermsLabel: 'Условия использования',
    sections: [
      {
        id: 'acceptance',
        number: '01',
        heading: 'Принятие условий',
        paragraphs: [
          'Открывая и используя платформу CSPU Finals (https://cspu.diyorsultanov.uz) — включая OTP-тестирование, открытые тренировки, Live Arena, кабинет студента (/profile) и проверку сертификатов (/verify) — вы соглашаетесь с настоящими Условиями использования и Политикой конфиденциальности.',
        ],
      },
      {
        id: 'purpose',
        number: '02',
        heading: 'Учебное назначение платформы',
        paragraphs: [
          'CSPU Finals предназначена для студентов, преподавателей и учебных групп с целью проведения экзаменационных тестов, самостоятельной подготовки, интерактивных занятий и выдачи цифровых сертификатов.',
          'Платформа должна использоваться исключительно в законных образовательных целях.',
        ],
      },
      {
        id: 'accounts',
        number: '03',
        heading: 'Профиль студента и безопасность доступа',
        paragraphs: [
          'Студенты, активировавшие или создавшие личный кабинет (/profile), самостоятельно отвечают за сохранность своего ID студента и персонального PIN-кода.',
          'Указание достоверного имени и учебной группы необходимо для корректного сопоставления результатов экзаменов и сертификатов с учебными ведомостями.',
        ],
      },
      {
        id: 'integrity',
        number: '04',
        heading: 'Академическая честность и запрещённые действия',
        paragraphs: [
          'Для поддержания честной оценки знаний пользователям запрещается:',
        ],
        bullets: [
          'Передавать действующие OTP-коды экзамена посторонним лицам;',
          'Проходить тесты или создавать профили от имени другого студента или преподавателя;',
          'Пытаться обойти таймеры тестирования, использовать автоматизированные скрипты/боты, злоупотреблять запросами или искать закрытые административные маршруты;',
          'Использовать оскорбительные никнеймы или неподобающие фото в Live Arena (ведущий вправе сбросить аватар или удалить нарушителя из игры).',
        ],
      },
      {
        id: 'certificates',
        number: '05',
        heading: 'Цифровые сертификаты и QR-проверка',
        paragraphs: [
          'Сертификаты, оформленные в CSPU Finals, содержат уникальный серийный номер и проверяются по QR-коду на странице /verify.',
          'Подделка, изменение реквизитов или использование чужого сертификата запрещены. Администратор вправе аннулировать ошибочно выданный или скомпрометированный сертификат.',
        ],
      },
      {
        id: 'ip',
        number: '06',
        heading: 'Банки вопросов и интеллектуальная собственность',
        paragraphs: [
          'Учебные вопросы, пояснения и материалы дисциплин принадлежат их авторам, преподавателям и соответствующим кафедрам.',
          'Интерфейс, программный код и фирменное оформление CSPU Finals принадлежат оператору платформы (Diyorbek Sultanov) и не подлежат коммерческому копированию без разрешения.',
        ],
      },
      {
        id: 'availability',
        number: '07',
        heading: 'Доступность сервиса и ограничение ответственности',
        paragraphs: [
          'Сервис предоставляется для удобства учебного процесса на условиях «как есть» (as is). Возможны плановые технические работы или кратковременные перебои связи.',
          'Окончательное решение по официальным учебным оценкам всегда остаётся за преподавателем и образовательным учреждением.',
        ],
      },
      {
        id: 'changes-contact',
        number: '08',
        heading: 'Изменение условий, блокировка и контакты',
        paragraphs: [
          'Администрация вправе приостанавливать профили при нарушении правил, архивировать устаревшие банки вопросов и обновлять настоящие Условия по мере развития платформы.',
          'Оператор: Diyorbek Sultanov. Электронная почта: diyorbeksultanov.ss@gmail.com. Сайт: diyorsultanov.uz. Обратная связь: /contact.',
        ],
      },
    ],
  },
};

export function getLegalDocument(kind: LegalDocKind, locale: Locale): LegalDocumentData {
  return kind === 'terms' ? TERMS_BY_LOCALE[locale] : PRIVACY_BY_LOCALE[locale];
}
