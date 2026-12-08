import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import type { Locale } from '../types/quiz';
import { buildCertificateVerifyUrl } from '../lib/certificateVerify';

export type CertificateTemplate = 'academic' | 'arena' | 'swiss';

export interface CertificateData {
  template: CertificateTemplate;
  lang: Locale;
  place: 1 | 2 | 3;
  name: string;
  group: string;
  subject: string;
  score: string;
  grade: string;
  date: string;
  sig1Name: string;
  sig1Role: string;
  sig2Name: string;
  sig2Role: string;
  serial: string;
  verifyBaseUrl?: string;
}

const CERT_DICT = {
  uz: {
    university: 'CHIRCHIQ DAVLAT PEDAGOGIKA UNIVERSITETI',
    platform: 'CSPU FINALS · AKADEMIK BAHOLASH PLATFORMASI',
    acadTitle: 'SERTIFIKAT',
    acadSubtitle: 'YUQORI AKADEMIK NATIJA UCHUN',
    acadLead: 'Ushbu sertifikat quyidagi talabaga taqdim etiladi:',
    acadBodyBeforeGroup: '',
    acadBodyMid: ' guruh talabasi ',
    acadBodyAfterSubject:
      ' boʻyicha oʻtkazilgan nazorat sinovida yuqori bilim darajasi va aʼlo natija koʻrsatganligi munosabati bilan taqdirlanadi.',
    metricScore: 'Natija:',
    metricGrade: 'Baho:',
    metricDate: 'Sana:',
    arenaBadge: 'LIVE ARENA · JONLI BELLASHUV',
    arenaTitle: 'GʻOLIBLIK DIPLOMI',
    arenaPlaces: {
      1: '1-OʻRIN MUTLAQ GʻOLIBI',
      2: '2-OʻRIN SOVRINDORI',
      3: '3-OʻRIN SOVRINDORI',
    },
    arenaBodyMid: ' ishtirokchisi ',
    arenaBodyAfterSubject:
      ' boʻyicha oʻtkazilgan CSPU Finals Live Arena intellektual bellashuvida tezkorlik va yuqori aniqlik koʻrsatgani uchun taqdirlanadi.',
    kpiResult: 'Natija',
    kpiBadge: 'Maqom / Seriya',
    kpiDate: 'Oʻtkazilgan sana',
    swissKicker: 'RASMIY AKADEMIK EʼTIROF',
    swissTitleLine1: 'Faxriy',
    swissTitleLine2: 'Yorliq',
    swissAwarded: 'Taqdirlanuvchi talaba',
    swissBodyMid: ' guruh talabasi ',
    swissBodyAfterSubject:
      ' doirasida namoyish etgan namunali bilimi, faolligi va yuqori koʻrsatkichi uchun mazkur faxriy yorliq bilan taqdirlanadi.',
    railGroup: 'Oʻquv guruhi',
    railDate: 'Berilgan sana',
    railSerial: 'Roʻyxat raqami',
    railVerify: 'Haqiqiylik kodi',
    sealTop: 'CSPU FINALS',
    sealMid: 'RASMIY',
    sealBot: '2026',
  },
  en: {
    university: 'CHIRCHIK STATE PEDAGOGICAL UNIVERSITY',
    platform: 'CSPU FINALS · ACADEMIC ASSESSMENT PLATFORM',
    acadTitle: 'CERTIFICATE',
    acadSubtitle: 'OF ACADEMIC EXCELLENCE',
    acadLead: 'This certificate is proudly presented to',
    acadBodyBeforeGroup: 'Student of Group ',
    acadBodyMid: ', in recognition of outstanding academic mastery and distinguished performance in ',
    acadBodyAfterSubject: '.',
    metricScore: 'Score:',
    metricGrade: 'Standing:',
    metricDate: 'Date:',
    arenaBadge: 'LIVE ARENA · CLASSROOM COMPETITION',
    arenaTitle: 'WINNER DIPLOMA',
    arenaPlaces: {
      1: '1ST PLACE CHAMPION',
      2: '2ND PLACE HONOREE',
      3: '3RD PLACE HONOREE',
    },
    arenaBodyMid: ' participant, awarded for exceptional speed, accuracy, and podium finish during the CSPU Finals Live Arena challenge in ',
    arenaBodyAfterSubject: '.',
    kpiResult: 'Performance',
    kpiBadge: 'Standing / Streak',
    kpiDate: 'Awarded On',
    swissKicker: 'OFFICIAL ACADEMIC RECOGNITION',
    swissTitleLine1: 'Certificate',
    swissTitleLine2: 'of Honor',
    swissAwarded: 'Awarded to',
    swissBodyMid: ' student for exemplary scholarship, dedication, and superior examination results in ',
    swissBodyAfterSubject: '.',
    railGroup: 'Academic Group',
    railDate: 'Date Issued',
    railSerial: 'Certificate ID',
    railVerify: 'Verification QR',
    sealTop: 'CSPU FINALS',
    sealMid: 'VERIFIED',
    sealBot: '2026',
  },
  ru: {
    university: 'ЧИРЧИКСКИЙ ГОСУДАРСТВЕННЫЙ ПЕДАГОГИЧЕСКИЙ УНИВЕРСИТЕТ',
    platform: 'CSPU FINALS · ПЛАТФОРМА АКАДЕМИЧЕСКОЙ ОЦЕНКИ',
    acadTitle: 'СЕРТИФИКАТ',
    acadSubtitle: 'ЗА ВЫСОКИЕ АКАДЕМИЧЕСКИЕ ДОСТИЖЕНИЯ',
    acadLead: 'Настоящим сертификатом награждается',
    acadBodyBeforeGroup: 'Студент группы ',
    acadBodyMid: ' за проявленный высокий уровень знаний и отличные результаты по дисциплине ',
    acadBodyAfterSubject: '.',
    metricScore: 'Результат:',
    metricGrade: 'Оценка:',
    metricDate: 'Дата:',
    arenaBadge: 'LIVE ARENA · ИНТЕЛЛЕКТУАЛЬНЫЙ ТУРНИР',
    arenaTitle: 'ДИПЛОМ ПОБЕДИТЕЛЯ',
    arenaPlaces: {
      1: 'ПОБЕДИТЕЛЬ · 1-Е МЕСТО',
      2: 'ПРИЗЁР · 2-Е МЕСТО',
      3: 'ПРИЗЁР · 3-Е МЕСТО',
    },
    arenaBodyMid: ' — участник турнира CSPU Finals Live Arena, награждается за высокую точность, скорость ответов и призовое место по теме ',
    arenaBodyAfterSubject: '.',
    kpiResult: 'Результат',
    kpiBadge: 'Статус / Серия',
    kpiDate: 'Дата выдачи',
    swissKicker: 'ОФИЦИАЛЬНОЕ АКАДЕМИЧЕСКОЕ ПРИЗНАНИЕ',
    swissTitleLine1: 'Почётная',
    swissTitleLine2: 'Грамота',
    swissAwarded: 'Награждается студент',
    swissBodyMid: ' за образцовые знания, активность и высокие показатели в рамках ',
    swissBodyAfterSubject: '.',
    railGroup: 'Учебная группа',
    railDate: 'Дата выдачи',
    railSerial: 'Рег. номер',
    railVerify: 'Код проверки',
    sealTop: 'CSPU FINALS',
    sealMid: 'ОФИЦИАЛЬНО',
    sealBot: '2026',
  },
} as const;

const CertQrSvg: React.FC<{ value: string; size?: number; fg?: string; bg?: string }> = ({
  value,
  size = 72,
  fg = '#13253F',
  bg = '#FFFFFF',
}) => {
  const qr = useMemo(() => {
    try {
      const model = QRCode.create(value || 'https://cspu-finals.vercel.app/verify', {
        errorCorrectionLevel: 'M',
      });
      const count = model.modules.size;
      const quiet = 2;
      const total = count + quiet * 2;
      const parts: string[] = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (model.modules.get(r, c)) {
            parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
          }
        }
      }
      return { total, pathData: parts.join('') };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) return null;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${qr.total} ${qr.total}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={value}
    >
      <rect width={qr.total} height={qr.total} fill={bg} />
      <path d={qr.pathData} fill={fg} />
    </svg>
  );
};

const CertBrandMark: React.FC<{
  size?: number;
  bg?: string;
  bar1?: string;
  bar3?: string;
}> = ({ size = 38, bg = '#1D3557', bar1 = '#F6F5F0', bar3 = '#C9D6E8' }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <rect width="64" height="64" rx="12" fill={bg} />
    <rect x="14" y="16" width="36" height="6" rx="2" fill={bar1} />
    <rect x="14" y="29" width="26" height="6" rx="2" fill={bar1} />
    <rect x="14" y="42" width="18" height="6" rx="2" fill={bar3} />
  </svg>
);

const OfficialSealSvg: React.FC<{ topTxt: string; midTxt: string; botTxt: string }> = ({
  topTxt,
  midTxt,
  botTxt,
}) => (
  <svg width="92" height="92" viewBox="0 0 110 110" fill="none" aria-hidden="true">
    <circle cx="55" cy="55" r="50" fill="#FBF5E6" stroke="#A67C37" strokeWidth="2.2" />
    <circle cx="55" cy="55" r="43" stroke="#C59B4E" strokeWidth="1" strokeDasharray="3 2.5" />
    <circle cx="55" cy="55" r="33" fill="#1D3557" />
    <circle cx="55" cy="55" r="29" stroke="#D7B778" strokeWidth="0.9" />
    <text
      x="55"
      y="47"
      textAnchor="middle"
      fill="#D7B778"
      fontFamily="IBM Plex Sans, sans-serif"
      fontSize="7.2"
      fontWeight="700"
      letterSpacing="1.2"
    >
      {topTxt}
    </text>
    <text
      x="55"
      y="59"
      textAnchor="middle"
      fill="#FFFFFF"
      fontFamily="Source Serif 4, Georgia, serif"
      fontSize="10"
      fontWeight="700"
      letterSpacing="0.8"
    >
      {midTxt}
    </text>
    <text
      x="55"
      y="70"
      textAnchor="middle"
      fill="#C9D6E8"
      fontFamily="IBM Plex Mono, monospace"
      fontSize="7.8"
      fontWeight="600"
    >
      {botTxt}
    </text>
  </svg>
);

const CornerOrnamentSvg: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <svg
    viewBox="0 0 44 44"
    fill="none"
    aria-hidden="true"
    style={{
      position: 'absolute',
      width: 44,
      height: 44,
      pointerEvents: 'none',
      ...style,
    }}
  >
    <path d="M2 2 H22 M2 2 V22" stroke="#1D3557" strokeWidth="2.5" />
    <path d="M9 9 H28 M9 9 V28" stroke="#C59B4E" strokeWidth="1.2" />
    <rect x="6" y="6" width="6" height="6" fill="#C59B4E" />
  </svg>
);

const MedalSvg: React.FC<{ place: 1 | 2 | 3 }> = ({ place }) => {
  const palette = {
    1: { main: '#C99534', rim: '#F2D289', inner: '#8C6218' },
    2: { main: '#6E7F96', rim: '#CBD5E1', inner: '#3E4C5E' },
    3: { main: '#B0653B', rim: '#E5B395', inner: '#6D3719' },
  }[place];
  return (
    <svg width="112" height="112" viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <circle cx="60" cy="60" r="52" fill="#FFFFFF" />
      <circle cx="60" cy="60" r="46" fill={palette.main} stroke={palette.rim} strokeWidth="4" />
      <circle
        cx="60"
        cy="60"
        r="35"
        fill={palette.inner}
        stroke={palette.rim}
        strokeWidth="1.5"
        strokeDasharray="3 2.5"
      />
      <text
        x="60"
        y="72"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Source Serif 4, Georgia, serif"
        fontSize="38"
        fontWeight="700"
      >
        {place}
      </text>
    </svg>
  );
};

/**
 * Exact 1122x794 (A4 Landscape 297mm x 210mm) archival print-safe Certificate sheet.
 * Uses explicit inline ink/paper colors so Dark Mode never inverts physical certificates.
 */
export const CertificateSheet: React.FC<{ data: CertificateData }> = ({ data }) => {
  const d = CERT_DICT[data.lang];
  const groupText = data.group.trim() || 'CSPU';
  const subjectText = data.subject.trim() || 'CSPU Finals';

  if (data.template === 'academic') {
    return (
      <div
        style={{
          width: 1122,
          height: 794,
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: '#FDFBF6',
          color: '#181A1F',
          fontFamily: "'IBM Plex Sans', -apple-system, sans-serif",
          userSelect: 'none',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 22,
            border: '2.5px solid #1D3557',
            pointerEvents: 'none',
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 31,
            border: '1px solid #C59B4E',
            pointerEvents: 'none',
          }}
        />
        <CornerOrnamentSvg style={{ top: 26, left: 26 }} />
        <CornerOrnamentSvg style={{ top: 26, right: 26, transform: 'scaleX(-1)' }} />
        <CornerOrnamentSvg style={{ bottom: 26, left: 26, transform: 'scaleY(-1)' }} />
        <CornerOrnamentSvg style={{ bottom: 26, right: 26, transform: 'scale(-1)' }} />

        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: 0.032,
            pointerEvents: 'none',
          }}
        >
          <CertBrandMark size={360} bg="#1D3557" bar1="#FFFFFF" bar3="#FFFFFF" />
        </div>

        <div
          style={{
            position: 'relative',
            zIndex: 2,
            height: '100%',
            padding: '58px 82px 54px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            textAlign: 'center',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <CertBrandMark size={36} />
              <div style={{ textAlign: 'left' }}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '0.16em',
                    textTransform: 'uppercase',
                    color: '#1D3557',
                  }}
                >
                  {d.university}
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: '#767D8A',
                  }}
                >
                  {d.platform}
                </div>
              </div>
            </div>
            <div style={{ width: 140, height: 2, backgroundColor: '#C59B4E', marginTop: 4 }} />
            <div
              style={{
                fontFamily: "'Source Serif 4', Georgia, serif",
                fontSize: 56,
                fontWeight: 700,
                letterSpacing: '0.09em',
                color: '#1D3557',
                lineHeight: 1,
                marginTop: 10,
              }}
            >
              {d.acadTitle}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                letterSpacing: '0.22em',
                textTransform: 'uppercase',
                color: '#A67C37',
                marginTop: 4,
              }}
            >
              {d.acadSubtitle}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <div style={{ fontSize: 14.5, color: '#4E5563' }}>{d.acadLead}</div>
            <div
              style={{
                fontFamily: "'Source Serif 4', Georgia, serif",
                fontSize: 42,
                fontWeight: 600,
                fontStyle: 'italic',
                color: '#181A1F',
                lineHeight: 1.15,
                padding: '0 24px 10px',
                borderBottom: '1.5px solid #D7B778',
                minWidth: 560,
                maxWidth: 880,
              }}
            >
              {data.name.trim() || '—'}
            </div>
            <p
              style={{
                fontSize: 15.5,
                lineHeight: 1.6,
                color: '#3A414E',
                maxWidth: 760,
                margin: 0,
              }}
            >
              {d.acadBodyBeforeGroup}
              <strong style={{ color: '#181A1F', fontWeight: 600 }}>{groupText}</strong>
              {d.acadBodyMid}
              <strong style={{ color: '#181A1F', fontWeight: 600 }}>«{subjectText}»</strong>
              {d.acadBodyAfterSubject}
            </p>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 24,
                backgroundColor: '#F5F2E9',
                padding: '10px 28px',
                borderRadius: 999,
                marginTop: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, fontSize: 13, color: '#4E5563' }}>
                <span>{d.metricScore}</span>
                <span
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 14.5,
                    fontWeight: 600,
                    color: '#1D3557',
                  }}
                >
                  {data.score || '—'}
                </span>
              </div>
              <span style={{ width: 4, height: 4, borderRadius: '50%', backgroundColor: '#C59B4E' }} />
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, fontSize: 13, color: '#4E5563' }}>
                <span>{d.metricGrade}</span>
                <span
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 14.5,
                    fontWeight: 600,
                    color: '#1D3557',
                  }}
                >
                  {data.grade || '—'}
                </span>
              </div>
              <span style={{ width: 4, height: 4, borderRadius: '50%', backgroundColor: '#C59B4E' }} />
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, fontSize: 13, color: '#4E5563' }}>
                <span>{d.metricDate}</span>
                <span
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 14.5,
                    fontWeight: 600,
                    color: '#1D3557',
                  }}
                >
                  {data.date || '—'}
                </span>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'end',
              gap: 32,
              paddingTop: 12,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 220, height: 1, backgroundColor: '#8E96A3', marginBottom: 4 }} />
              <div style={{ fontSize: 14, fontWeight: 700, color: '#181A1F' }}>{data.sig1Name}</div>
              <div style={{ fontSize: 11.5, color: '#767D8A' }}>{data.sig1Role}</div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <OfficialSealSvg topTxt={d.sealTop} midTxt={d.sealMid} botTxt={d.sealBot} />
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div
                  style={{
                    backgroundColor: '#FFFFFF',
                    padding: 5,
                    borderRadius: 6,
                    boxShadow: '0 2px 8px rgba(24, 26, 31, 0.08)',
                  }}
                >
                  <CertQrSvg
                    value={buildCertificateVerifyUrl(data.serial, data.verifyBaseUrl)}
                    size={74}
                    fg="#13253F"
                    bg="#FFFFFF"
                  />
                </div>
                <div
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 10,
                    fontWeight: 600,
                    color: '#4E5563',
                    letterSpacing: '0.04em',
                  }}
                >
                  {data.serial}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 220, height: 1, backgroundColor: '#8E96A3', marginBottom: 4 }} />
              <div style={{ fontSize: 14, fontWeight: 700, color: '#181A1F' }}>{data.sig2Name}</div>
              <div style={{ fontSize: 11.5, color: '#767D8A' }}>{data.sig2Role}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (data.template === 'arena') {
    const medalColors = {
      1: { bar: '#B8862D', soft: '#FAF3E3', dark: '#7D5714' },
      2: { bar: '#5B6B82', soft: '#EEF2F7', dark: '#374354' },
      3: { bar: '#A45A32', soft: '#F9EDE6', dark: '#6E371A' },
    }[data.place];

    return (
      <div
        style={{
          width: 1122,
          height: 794,
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: '#FFFFFF',
          color: '#181A1F',
          fontFamily: "'IBM Plex Sans', -apple-system, sans-serif",
          userSelect: 'none',
        }}
      >
        <div
          style={{
            height: 158,
            backgroundColor: '#13253F',
            color: '#FFFFFF',
            padding: '36px 72px 0',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            position: 'relative',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <CertBrandMark size={42} bg="#FFFFFF" bar1="#13253F" bar3="#5A78A0" />
            <div>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: '#FFFFFF',
                }}
              >
                {d.university}
              </div>
              <div style={{ fontSize: 11.5, color: '#B7C8DF', marginTop: 3 }}>{d.platform}</div>
            </div>
          </div>

          <div
            style={{
              backgroundColor: 'rgba(255,255,255,0.1)',
              padding: '8px 16px',
              borderRadius: 999,
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '0.06em',
              color: '#E6EFFA',
            }}
          >
            {d.arenaBadge}
          </div>

          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 6,
              backgroundColor: medalColors.bar,
            }}
          />
        </div>

        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: 94,
            transform: 'translateX(-50%)',
            zIndex: 5,
          }}
        >
          <MedalSvg place={data.place} />
        </div>

        <div
          style={{
            padding: '82px 84px 48px',
            height: 794 - 158,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            textAlign: 'center',
            boxSizing: 'border-box',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                backgroundColor: medalColors.soft,
                color: medalColors.dark,
                padding: '6px 20px',
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
              }}
            >
              {d.arenaPlaces[data.place]}
            </div>
            <div
              style={{
                fontFamily: "'Source Serif 4', Georgia, serif",
                fontSize: 46,
                fontWeight: 700,
                color: '#13253F',
                letterSpacing: '0.04em',
                marginTop: 10,
                lineHeight: 1.05,
              }}
            >
              {d.arenaTitle}
            </div>
            <div
              style={{
                fontFamily: "'Source Serif 4', Georgia, serif",
                fontSize: 40,
                fontWeight: 700,
                color: '#181A1F',
                marginTop: 14,
                lineHeight: 1.15,
              }}
            >
              {data.name.trim() || '—'}
            </div>
            <p
              style={{
                fontSize: 15,
                color: '#4E5563',
                maxWidth: 720,
                margin: '10px auto 0',
                lineHeight: 1.55,
              }}
            >
              <strong style={{ color: '#181A1F', fontWeight: 600 }}>{groupText}</strong>
              {d.arenaBodyMid}
              <strong style={{ color: '#181A1F', fontWeight: 600 }}>«{subjectText}»</strong>
              {d.arenaBodyAfterSubject}
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 16,
                maxWidth: 720,
                width: '100%',
                margin: '18px auto 0',
              }}
            >
              <div style={{ backgroundColor: '#F6F5F0', borderRadius: 12, padding: '13px 16px' }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: '#767D8A',
                  }}
                >
                  {d.kpiResult}
                </div>
                <div
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 20,
                    fontWeight: 700,
                    color: '#13253F',
                    marginTop: 4,
                  }}
                >
                  {data.score || '—'}
                </div>
              </div>
              <div style={{ backgroundColor: '#F6F5F0', borderRadius: 12, padding: '13px 16px' }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: '#767D8A',
                  }}
                >
                  {d.kpiBadge}
                </div>
                <div
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 20,
                    fontWeight: 700,
                    color: '#13253F',
                    marginTop: 4,
                  }}
                >
                  {data.grade || '—'}
                </div>
              </div>
              <div style={{ backgroundColor: '#F6F5F0', borderRadius: 12, padding: '13px 16px' }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: '#767D8A',
                  }}
                >
                  {d.kpiDate}
                </div>
                <div
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 20,
                    fontWeight: 700,
                    color: '#13253F',
                    marginTop: 4,
                  }}
                >
                  {data.date || '—'}
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              paddingTop: 16,
              borderTop: '1px solid #EAE7DE',
            }}
          >
            <div style={{ display: 'flex', gap: 48 }}>
              <div style={{ textAlign: 'left' }}>
                <div style={{ width: 190, height: 1, backgroundColor: '#8E96A3', marginBottom: 6 }} />
                <div style={{ fontSize: 14, fontWeight: 700, color: '#181A1F' }}>{data.sig1Name}</div>
                <div style={{ fontSize: 11.5, color: '#767D8A' }}>{data.sig1Role}</div>
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ width: 190, height: 1, backgroundColor: '#8E96A3', marginBottom: 6 }} />
                <div style={{ fontSize: 14, fontWeight: 700, color: '#181A1F' }}>{data.sig2Name}</div>
                <div style={{ fontSize: 11.5, color: '#767D8A' }}>{data.sig2Role}</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'right' }}>
              <div>
                <div
                  style={{
                    fontSize: 10,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: '#767D8A',
                  }}
                >
                  {d.railSerial}
                </div>
                <div
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: '#13253F',
                    marginTop: 2,
                  }}
                >
                  {data.serial}
                </div>
              </div>
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  padding: 5,
                  borderRadius: 6,
                  boxShadow: '0 2px 8px rgba(24, 26, 31, 0.08)',
                }}
              >
                <CertQrSvg
                  value={buildCertificateVerifyUrl(data.serial, data.verifyBaseUrl)}
                  size={70}
                  fg="#13253F"
                  bg="#FFFFFF"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Template 3: Swiss-Academic Minimalist Editorial
  return (
    <div
      style={{
        width: 1122,
        height: 794,
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: '#FAF9F5',
        color: '#181A1F',
        fontFamily: "'IBM Plex Sans', -apple-system, sans-serif",
        display: 'grid',
        gridTemplateColumns: '312px 1fr',
        userSelect: 'none',
      }}
    >
      <div
        style={{
          backgroundColor: '#1D3557',
          color: '#FFFFFF',
          padding: '52px 38px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'relative',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            width: 6,
            backgroundColor: '#C59B4E',
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <CertBrandMark size={50} bg="#FFFFFF" bar1="#1D3557" bar3="#6B88B0" />
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              lineHeight: 1.55,
              color: '#E6EFFA',
            }}
          >
            {d.university}
          </div>
          <div style={{ fontSize: 11, color: '#9BB3D1', lineHeight: 1.5 }}>{d.platform}</div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            borderTop: '1px solid rgba(255,255,255,0.16)',
            paddingTop: 20,
          }}
        >
          <div>
            <div style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#9BB3D1' }}>
              {d.railGroup}
            </div>
            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 13, fontWeight: 600, color: '#FFFFFF', marginTop: 3 }}>
              {groupText}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#9BB3D1' }}>
              {d.railDate}
            </div>
            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 13, fontWeight: 600, color: '#FFFFFF', marginTop: 3 }}>
              {data.date || '—'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#9BB3D1' }}>
              {d.railSerial}
            </div>
            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 13, fontWeight: 600, color: '#FFFFFF', marginTop: 3 }}>
              {data.serial}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            paddingTop: 20,
            borderTop: '1px solid rgba(255,255,255,0.16)',
          }}
        >
          <div style={{ backgroundColor: '#FFFFFF', padding: 5, borderRadius: 6 }}>
            <CertQrSvg
              value={buildCertificateVerifyUrl(data.serial, data.verifyBaseUrl)}
              size={76}
              fg="#13253F"
              bg="#FFFFFF"
            />
          </div>
          <div>
            <div style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#9BB3D1' }}>
              {d.railVerify}
            </div>
            <div style={{ fontSize: 11, color: '#D5E2F0', marginTop: 3, lineHeight: 1.4 }}>
              CSPU Finals Digital Registry
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          padding: '60px 68px 54px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          textAlign: 'left',
          boxSizing: 'border-box',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: '#A67C37',
            }}
          >
            {d.swissKicker}
          </div>
          <div
            style={{
              fontFamily: "'Source Serif 4', Georgia, serif",
              fontSize: 54,
              fontWeight: 700,
              color: '#181A1F',
              lineHeight: 1.04,
              marginTop: 10,
            }}
          >
            {d.swissTitleLine1}
            <br />
            {d.swissTitleLine2}
          </div>
          <div style={{ width: 68, height: 4, backgroundColor: '#1D3557', marginTop: 20 }} />

          <div style={{ marginTop: 24 }}>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                color: '#767D8A',
              }}
            >
              {d.swissAwarded}
            </div>
            <div
              style={{
                fontFamily: "'Source Serif 4', Georgia, serif",
                fontSize: 42,
                fontWeight: 700,
                color: '#1D3557',
                lineHeight: 1.12,
                marginTop: 6,
              }}
            >
              {data.name.trim() || '—'}
            </div>
          </div>

          <p
            style={{
              fontSize: 15.5,
              lineHeight: 1.65,
              color: '#3A414E',
              maxWidth: 620,
              marginTop: 18,
            }}
          >
            <strong style={{ color: '#181A1F', fontWeight: 600 }}>{groupText}</strong>
            {d.swissBodyMid}
            <strong style={{ color: '#181A1F', fontWeight: 600 }}>«{subjectText}»</strong>
            {d.swissBodyAfterSubject}
          </p>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 14,
              marginTop: 24,
              padding: '12px 20px',
              backgroundColor: '#EFEDE6',
              borderRadius: 10,
            }}
          >
            <span
              style={{
                backgroundColor: '#1D3557',
                color: '#FFFFFF',
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 14,
                fontWeight: 600,
                padding: '6px 12px',
                borderRadius: 6,
              }}
            >
              {data.score || '—'}
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: '#181A1F' }}>
              {data.grade || '—'}
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 36,
            paddingTop: 24,
            borderTop: '1px solid #E4E0D6',
          }}
        >
          <div style={{ textAlign: 'left' }}>
            <div style={{ width: 220, height: 1, backgroundColor: '#8E96A3', marginBottom: 8 }} />
            <div style={{ fontSize: 14, fontWeight: 700, color: '#181A1F' }}>{data.sig1Name}</div>
            <div style={{ fontSize: 11.5, color: '#767D8A' }}>{data.sig1Role}</div>
          </div>
          <div style={{ textAlign: 'left' }}>
            <div style={{ width: 220, height: 1, backgroundColor: '#8E96A3', marginBottom: 8 }} />
            <div style={{ fontSize: 14, fontWeight: 700, color: '#181A1F' }}>{data.sig2Name}</div>
            <div style={{ fontSize: 11.5, color: '#767D8A' }}>{data.sig2Role}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
