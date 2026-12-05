import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type { Group } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { ToggleSwitch } from '../../components/ToggleSwitch';

type ToolSubTab = 'wheel' | 'timer' | 'poll';

const WHEEL_COLORS = [
  '#1D3557',
  '#2E5BFF',
  '#17A673',
  '#E8453C',
  '#D98D0B',
  '#6E44FF',
  '#0E7C7B',
  '#9E2A2B',
];

const TEAM_COLORS = ['#E8453C', '#2E5BFF', '#17A673', '#D98D0B'];

function playTone(freq: number, dur = 0.12, gainVal = 0.14): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
    window.setTimeout(() => void ctx.close(), Math.round(dur * 1000) + 150);
  } catch {
    // ignore audio block
  }
}

function playBellFanfare(): void {
  playTone(587.33, 0.18, 0.16);
  window.setTimeout(() => playTone(783.99, 0.22, 0.16), 140);
  window.setTimeout(() => playTone(1046.5, 0.36, 0.18), 290);
}

const DEFAULT_NAMES = [
  'Abdullayeva Madina',
  'Alimov Bekzod',
  'Karimova Sevara',
  'Raximov Sardor',
  'Toshmatova Dilnoza',
  'Yusupov Javohir',
  'Nazarova Shahzoda',
  'Qodirov Temur',
].join('\n');

export const ClassroomToolsTab: React.FC = () => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<ToolSubTab>('wheel');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);

  // 1. Spin Wheel state
  const [namesText, setNamesText] = useState(DEFAULT_NAMES);
  const [originalPool, setOriginalPool] = useState(DEFAULT_NAMES);
  const [removePicked, setRemovePicked] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [loadingGroupId, setLoadingGroupId] = useState('');
  const spinTimerRef = useRef<number | null>(null);

  // 2. Projector Countdown Timer state
  const [timerTotalSec, setTimerTotalSec] = useState(180);
  const [timerLeftSec, setTimerLeftSec] = useState(180);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSound, setTimerSound] = useState(true);
  const [customMinutes, setCustomMinutes] = useState('5');

  // 3. Quick Live Poll & Team Scoreboard state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<Array<{ id: string; label: string; votes: number }>>([
    { id: '1', label: 'A', votes: 0 },
    { id: '2', label: 'B', votes: 0 },
    { id: '3', label: 'C', votes: 0 },
    { id: '4', label: 'D', votes: 0 },
  ]);
  const [teams, setTeams] = useState([
    { id: 1, name: '1', score: 0, color: TEAM_COLORS[0] },
    { id: 2, name: '2', score: 0, color: TEAM_COLORS[1] },
    { id: 3, name: '3', score: 0, color: TEAM_COLORS[2] },
    { id: 4, name: '4', score: 0, color: TEAM_COLORS[3] },
  ]);

  useEffect(() => {
    void quizService
      .listGroups()
      .then((list) => setGroups(list.filter((g) => !g.is_archived)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerLeftSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          if (timerSound) playBellFanfare();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerSound]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const wheelItems = useMemo(
    () =>
      namesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    [namesText]
  );

  const handleLoadGroupRoster = async (groupId: string) => {
    setLoadingGroupId(groupId);
    if (!groupId) return;
    try {
      const otps = await quizService.listOtps(groupId);
      const uniqueNames = Array.from(
        new Set(
          otps
            .map((o) => o.assigned_student_name?.trim())
            .filter((n): n is string => Boolean(n && n.length > 0))
        )
      );
      if (uniqueNames.length >= 2) {
        const joined = uniqueNames.join('\n');
        setNamesText(joined);
        setOriginalPool(joined);
        setWinner(null);
      }
    } finally {
      setLoadingGroupId('');
    }
  };

  const handleSpin = () => {
    if (spinning || wheelItems.length < 2) return;
    setSpinning(true);
    setWinner(null);
    playTone(440, 0.08, 0.12);

    const n = wheelItems.length;
    const chosenIdx = Math.floor(Math.random() * n);
    const sliceDeg = 360 / n;
    const sliceCenter = chosenIdx * sliceDeg + sliceDeg / 2;
    const extraSpins = 360 * (5 + Math.floor(Math.random() * 3));
    const currentMod = ((rotation % 360) + 360) % 360;
    const targetMod = (360 - sliceCenter) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    const nextRot = rotation + extraSpins + delta;
    setRotation(nextRot);

    spinTimerRef.current = window.setTimeout(() => {
      const pickedName = wheelItems[chosenIdx];
      setSpinning(false);
      setWinner(pickedName);
      playBellFanfare();
      if (removePicked && wheelItems.length > 2) {
        const remaining = wheelItems.filter((_, i) => i !== chosenIdx);
        setNamesText(remaining.join('\n'));
      }
    }, 3600);
  };

  const setTimerPreset = (sec: number) => {
    setTimerRunning(false);
    setTimerTotalSec(sec);
    setTimerLeftSec(sec);
  };

  const timerPct = timerTotalSec > 0 ? Math.round((timerLeftSec / timerTotalSec) * 100) : 0;
  const minsStr = String(Math.floor(timerLeftSec / 60)).padStart(2, '0');
  const secsStr = String(timerLeftSec % 60).padStart(2, '0');

  const totalPollVotes = pollOptions.reduce((sum, o) => sum + o.votes, 0);

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs + Fullscreen Toggle */}
      <section className="sheet rounded-2xl p-5 sm:p-7 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
              {t.classroom.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#4E5563] max-w-2xl leading-relaxed">
              {t.classroom.lead}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="btn-primary min-h-[42px] text-xs sm:text-sm px-4 shrink-0"
          >
            {isFullscreen ? t.classroom.exitFullscreenBtn : t.classroom.fullscreenBtn}
          </button>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex bg-[#EFEDE6] p-1 rounded-xl gap-1 w-full sm:w-auto">
          {(
            [
              { id: 'wheel', label: t.classroom.tabWheel },
              { id: 'timer', label: t.classroom.tabTimer },
              { id: 'poll', label: t.classroom.tabPoll },
            ] as Array<{ id: ToolSubTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[40px] px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors text-center ${
                subTab === tab.id
                  ? 'bg-[#FFFFFF] text-[#181A1F]'
                  : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* TOOL 1: RANDOM STUDENT SPIN WHEEL */}
      {subTab === 'wheel' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 sheet rounded-2xl p-6 sm:p-8 flex flex-col items-center gap-6">
            <div className="relative w-full max-w-[340px] aspect-square flex items-center justify-center">
              {/* Top Pointer Marker (pure triangle SVG) */}
              <svg
                viewBox="0 0 32 24"
                className="w-8 h-6 absolute -top-2 left-1/2 -translate-x-1/2 z-10"
                aria-hidden="true"
              >
                <polygon points="16,24 2,2 30,2" fill="#E8453C" />
              </svg>

              <svg
                viewBox="0 0 300 300"
                className="w-full h-full"
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transition: spinning ? 'transform 3.6s cubic-bezier(0.14, 0.85, 0.22, 1)' : 'none',
                }}
              >
                {wheelItems.length < 2 ? (
                  <circle cx="150" cy="150" r="142" fill="#EFEDE6" />
                ) : (
                  wheelItems.map((label, i) => {
                    const n = wheelItems.length;
                    const a0 = ((i * 360) / n - 90) * (Math.PI / 180);
                    const a1 = (((i + 1) * 360) / n - 90) * (Math.PI / 180);
                    const x0 = 150 + 142 * Math.cos(a0);
                    const y0 = 150 + 142 * Math.sin(a0);
                    const x1 = 150 + 142 * Math.cos(a1);
                    const y1 = 150 + 142 * Math.sin(a1);
                    const largeArc = 360 / n > 180 ? 1 : 0;
                    const midDeg = (i * 360) / n + 180 / n - 90;
                    const fill = WHEEL_COLORS[i % WHEEL_COLORS.length];
                    return (
                      <g key={`${label}-${i}`}>
                        <path
                          d={`M150,150 L${x0.toFixed(2)},${y0.toFixed(2)} A142,142 0 ${largeArc},1 ${x1.toFixed(2)},${y1.toFixed(2)} Z`}
                          fill={fill}
                        />
                        <text
                          x="150"
                          y="150"
                          fill="#FFFFFF"
                          fontSize={n > 14 ? '9' : '11.5'}
                          fontWeight="700"
                          textAnchor="end"
                          dominantBaseline="middle"
                          transform={`rotate(${midDeg}, 150, 150) translate(128, 0)`}
                        >
                          {label.slice(0, 16)}
                        </text>
                      </g>
                    );
                  })
                )}
                <circle cx="150" cy="150" r="24" fill="#FFFFFF" />
                <circle cx="150" cy="150" r="10" fill="#1D3557" />
              </svg>
            </div>

            {winner && (
              <div className="w-full rounded-2xl bg-[#E5F2EC] p-5 text-center space-y-1">
                <div className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[#1F6B48]">
                  {t.classroom.wheelWinnerLabel}
                </div>
                <div className="font-academic text-2xl sm:text-3xl font-bold text-[#181A1F]">
                  {winner}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
              <button
                type="button"
                disabled={spinning || wheelItems.length < 2}
                onClick={handleSpin}
                className="btn-primary min-h-[48px] px-8 text-base font-semibold"
              >
                {spinning ? t.classroom.wheelSpinning : t.classroom.wheelSpinBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNamesText(originalPool);
                  setWinner(null);
                }}
                className="btn-secondary min-h-[48px] px-4 text-sm"
              >
                {t.classroom.wheelResetPool}
              </button>
            </div>
            {wheelItems.length < 2 && (
              <p className="text-xs text-[#9E2A2B] font-medium">{t.classroom.wheelNeedTwo}</p>
            )}
          </div>

          <div className="lg:col-span-5 sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
              {t.classroom.wheelHeading}
            </h2>

            {groups.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
                  {t.classroom.wheelLoadGroup}
                </label>
                <select
                  value={loadingGroupId}
                  onChange={(e) => void handleLoadGroupRoster(e.target.value)}
                  className="field-input text-sm cursor-pointer"
                >
                  <option value="">{t.classroom.wheelSelectGroup}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.classroom.wheelNamesLabel} ({wheelItems.length})
              </label>
              <textarea
                rows={9}
                value={namesText}
                onChange={(e) => {
                  setNamesText(e.target.value);
                  if (!spinning) setOriginalPool(e.target.value);
                }}
                className="field-input font-mono-tabular text-xs sm:text-sm"
              />
            </div>

            <div className="rounded-xl bg-[#F2F0EA]">
              <ToggleSwitch
                checked={removePicked}
                onChange={setRemovePicked}
                label={t.classroom.wheelRemovePicked}
              />
            </div>
          </div>
        </section>
      )}

      {/* TOOL 2: PROJECTOR CLASSROOM TIMER */}
      {subTab === 'timer' && (
        <section className="sheet rounded-2xl p-6 sm:p-10 space-y-7 max-w-3xl mx-auto text-center">
          <div className="space-y-1">
            <div className="font-mono-tabular text-xs font-bold uppercase tracking-widest text-[#1D3557]">
              {t.classroom.timerHeading}
            </div>
            <div
              className={`font-mono-tabular text-7xl sm:text-8xl font-bold tracking-tight py-4 ${
                timerLeftSec === 0
                  ? 'text-[#9E2A2B]'
                  : timerLeftSec <= 15
                    ? 'text-[#9A6316]'
                    : 'text-[#181A1F]'
              }`}
            >
              {minsStr}:{secsStr}
            </div>
            {timerLeftSec === 0 && (
              <div className="inline-block px-4 py-1.5 rounded-full bg-[#F8E8E8] text-[#9E2A2B] text-sm font-bold">
                {t.classroom.timerDone}
              </div>
            )}
          </div>

          <div className="h-3.5 rounded-full bg-[#EFEDE6] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${timerPct}%`,
                backgroundColor:
                  timerLeftSec === 0 ? '#9E2A2B' : timerLeftSec <= 15 ? '#D98D0B' : '#1D3557',
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {[
              { label: '30s', sec: 30 },
              { label: '1m', sec: 60 },
              { label: '2m', sec: 120 },
              { label: '3m', sec: 180 },
              { label: '5m', sec: 300 },
              { label: '10m', sec: 600 },
              { label: '15m', sec: 900 },
            ].map((p) => (
              <button
                key={p.sec}
                type="button"
                onClick={() => setTimerPreset(p.sec)}
                className={`px-3.5 py-2 rounded-xl font-mono-tabular text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                  timerTotalSec === p.sec
                    ? 'bg-[#1D3557] text-[#FFFFFF]'
                    : 'bg-[#EFEDE6] text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (timerLeftSec === 0) setTimerLeftSec(timerTotalSec);
                setTimerRunning((r) => !r);
              }}
              className="btn-primary min-h-[48px] px-8 text-base font-semibold"
            >
              {timerRunning ? t.classroom.timerPause : t.classroom.timerStart}
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setTimerLeftSec(timerTotalSec);
              }}
              className="btn-secondary min-h-[48px] px-5 text-sm"
            >
              {t.classroom.timerReset}
            </button>
            <button
              type="button"
              onClick={() => setTimerSound((s) => !s)}
              className="btn-ghost min-h-[44px] text-xs"
            >
              {timerSound ? t.classroom.timerSoundOn : t.classroom.timerSoundOff}
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const mins = Math.max(1, Math.min(180, Number(customMinutes) || 1));
              setTimerPreset(mins * 60);
            }}
            className="flex items-center justify-center gap-2 pt-2"
          >
            <input
              type="number"
              min={1}
              max={180}
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              className="field-input w-24 text-center font-mono-tabular py-2"
              aria-label={t.classroom.timerCustomMin}
            />
            <button type="submit" className="btn-secondary text-xs py-2.5 px-4">
              {t.classroom.timerCustomMin}
            </button>
          </form>
        </section>
      )}

      {/* TOOL 3: QUICK LIVE POLL & TEAM SCOREBOARD */}
      {subTab === 'poll' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Quick Classroom Vote Tally */}
          <article className="lg:col-span-7 sheet rounded-2xl p-5 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.classroom.pollHeading}
              </h2>
              <span className="font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-md bg-[#E7EEF6] text-[#1D3557]">
                {t.classroom.pollTotalVotes}: {totalPollVotes}
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4E5563] mb-1.5">
                {t.classroom.pollQuestionLabel}
              </label>
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder={t.classroom.pollQuestionPlaceholder}
                className="field-input text-sm sm:text-base font-medium"
              />
            </div>

            <div className="space-y-3">
              {pollOptions.map((opt, idx) => {
                const pct = totalPollVotes > 0 ? Math.round((opt.votes / totalPollVotes) * 100) : 0;
                const col = WHEEL_COLORS[idx % WHEEL_COLORS.length];
                return (
                  <div key={opt.id} className="rounded-xl bg-[#F2F0EA] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt.label}
                        onChange={(e) =>
                          setPollOptions((prev) =>
                            prev.map((o) => (o.id === opt.id ? { ...o, label: e.target.value } : o))
                          )
                        }
                        className="field-input py-1.5 px-3 text-sm font-semibold bg-[#FFFFFF]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPollOptions((prev) =>
                            prev.map((o) =>
                              o.id === opt.id ? { ...o, votes: Math.max(0, o.votes - 1) } : o
                            )
                          )
                        }
                        className="btn-secondary py-1.5 px-3 font-mono-tabular text-sm shrink-0"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPollOptions((prev) =>
                            prev.map((o) => (o.id === opt.id ? { ...o, votes: o.votes + 1 } : o))
                          )
                        }
                        className="btn-primary py-1.5 px-4 font-mono-tabular text-sm shrink-0"
                      >
                        +1
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPollOptions((prev) =>
                          prev.map((o) => (o.id === opt.id ? { ...o, votes: o.votes + 1 } : o))
                        )
                      }
                      className="w-full text-left space-y-1 cursor-pointer bg-transparent p-0"
                    >
                      <div className="h-3 rounded-full bg-[#FFFFFF] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{ width: `${pct}%`, backgroundColor: col }}
                        />
                      </div>
                      <div className="flex items-center justify-between font-mono-tabular text-xs text-[#4E5563]">
                        <span>{t.classroom.pollVoteHint}</span>
                        <span className="font-bold text-[#181A1F]">
                          {opt.votes} ({pct}%)
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {pollOptions.length < 6 && (
                <button
                  type="button"
                  onClick={() =>
                    setPollOptions((prev) => [
                      ...prev,
                      { id: String(Date.now()), label: String.fromCharCode(65 + prev.length), votes: 0 },
                    ])
                  }
                  className="btn-secondary text-xs py-2 px-3.5"
                >
                  {t.classroom.pollAddOption}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setPollOptions((prev) => prev.map((o) => ({ ...o, votes: 0 })))
                }
                className="btn-ghost text-xs py-2 px-3"
              >
                {t.classroom.pollResetVotes}
              </button>
            </div>
          </article>

          {/* Classroom Team Scoreboard */}
          <article className="lg:col-span-5 sheet rounded-2xl p-5 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-academic text-xl font-semibold text-[#181A1F]">
                {t.classroom.scoreHeading}
              </h2>
              <button
                type="button"
                onClick={() => setTeams((prev) => prev.map((tm) => ({ ...tm, score: 0 })))}
                className="btn-ghost text-xs py-1 px-2.5"
              >
                {t.classroom.scoreReset}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              {teams.map((team) => (
                <div
                  key={team.id}
                  className="rounded-xl p-4 text-white flex items-center justify-between gap-3"
                  style={{ backgroundColor: team.color }}
                >
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider opacity-85">
                      {t.classroom.scoreTeamPrefix} {team.name}
                    </div>
                    <div className="font-mono-tabular text-3xl font-bold mt-0.5">{team.score}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setTeams((prev) =>
                          prev.map((x) =>
                            x.id === team.id ? { ...x, score: Math.max(0, x.score - 10) } : x
                          )
                        )
                      }
                      className="px-2.5 py-2 rounded-lg bg-black/20 hover:bg-black/30 text-white font-mono-tabular text-xs font-bold cursor-pointer"
                    >
                      -10
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setTeams((prev) =>
                          prev.map((x) =>
                            x.id === team.id ? { ...x, score: x.score + 10 } : x
                          )
                        )
                      }
                      className="px-3 py-2 rounded-lg bg-white text-[#181A1F] font-mono-tabular text-xs font-bold cursor-pointer"
                    >
                      +10
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setTeams((prev) =>
                          prev.map((x) =>
                            x.id === team.id ? { ...x, score: x.score + 50 } : x
                          )
                        )
                      }
                      className="px-2.5 py-2 rounded-lg bg-black/20 hover:bg-black/30 text-white font-mono-tabular text-xs font-bold cursor-pointer"
                    >
                      +50
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </article>
        </section>
      )}
    </div>
  );
};
