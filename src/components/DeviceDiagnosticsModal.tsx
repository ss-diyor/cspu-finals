import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { quizService } from '../services/quizService';
import { detectDeviceSummary } from '../lib/adminAudit';
import { Modal } from './Modal';

interface DeviceDiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
}

type CheckState = 'running' | 'ok' | 'warn' | 'fail';

interface CheckRow {
  key: string;
  label: string;
  state: CheckState;
  detail: string;
}

function playDiagnosticChime(): boolean {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.26);
    });
    window.setTimeout(() => void ctx.close(), 700);
    return true;
  } catch {
    return false;
  }
}

export const DeviceDiagnosticsModal: React.FC<DeviceDiagnosticsModalProps> = ({
  open,
  onClose,
}) => {
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState<CheckRow[]>([]);
  const [audioPlayed, setAudioPlayed] = useState(false);

  const runDiagnostics = useCallback(async () => {
    setRunning(true);
    setAudioPlayed(false);

    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const dev = detectDeviceSummary();

    let storageOk = false;
    try {
      const testKey = '__cspu_diag_probe__';
      localStorage.setItem(testKey, '1');
      storageOk = localStorage.getItem(testKey) === '1';
      localStorage.removeItem(testKey);
    } catch {
      storageOk = false;
    }

    const audioSupported = Boolean(
      typeof window !== 'undefined' &&
        (window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
    );

    setRows([
      {
        key: 'net',
        label: t.diag.checkNetwork,
        state: online ? 'ok' : 'fail',
        detail: online ? t.diag.netOnline : t.diag.netOffline,
      },
      {
        key: 'ping',
        label: t.diag.checkLatency,
        state: 'running',
        detail: t.diag.statusRunning,
      },
      {
        key: 'storage',
        label: t.diag.checkStorage,
        state: storageOk ? 'ok' : 'warn',
        detail: storageOk ? t.diag.storageOk : t.diag.storageFail,
      },
      {
        key: 'device',
        label: t.diag.checkDevice,
        state: 'ok',
        detail: t.diag.deviceOk
          .replace('{device}', dev.userAgentShort)
          .replace('{tz}', dev.timezone),
      },
      {
        key: 'audio',
        label: t.diag.checkAudio,
        state: audioSupported ? 'ok' : 'warn',
        detail: t.diag.audioReady,
      },
    ]);

    let pingState: CheckState = 'fail';
    let pingDetail = t.diag.latencyFailed;
    const t0 = performance.now();
    try {
      await quizService.listPublicQuizzes();
      const ms = Math.max(1, Math.round(performance.now() - t0));
      if (ms <= 750) {
        pingState = 'ok';
        pingDetail = t.diag.latencyFast.replace('{ms}', String(ms));
      } else {
        pingState = 'warn';
        pingDetail = t.diag.latencySlow.replace('{ms}', String(ms));
      }
    } catch {
      pingState = 'fail';
      pingDetail = t.diag.latencyFailed;
    }

    setRows((prev) =>
      prev.map((r) => (r.key === 'ping' ? { ...r, state: pingState, detail: pingDetail } : r))
    );
    setRunning(false);
  }, [t]);

  useEffect(() => {
    if (open) {
      void runDiagnostics();
    }
  }, [open, runDiagnostics]);

  const hasFail = rows.some((r) => r.state === 'fail');
  const hasWarn = rows.some((r) => r.state === 'warn');

  const bannerTone = running
    ? 'bg-[#E7EEF6] text-[#1D3557]'
    : hasFail
      ? 'bg-[#F8E8E8] text-[#9E2A2B]'
      : hasWarn
        ? 'bg-[#F7EFE1] text-[#9A6316]'
        : 'bg-[#E5F2EC] text-[#1F6B48]';

  const bannerText = running
    ? t.diag.statusRunning
    : hasFail || hasWarn
      ? t.diag.statusWarn
      : t.diag.statusReady;

  return (
    <Modal open={open} title={t.diag.title} onClose={onClose} maxWidthClass="max-w-xl">
      <div className="space-y-4">
        <p className="text-xs sm:text-sm text-[#4E5563] leading-relaxed">{t.diag.lead}</p>

        <div className={`rounded-xl px-4 py-3 text-sm font-semibold ${bannerTone}`}>
          {bannerText}
        </div>

        <div className="space-y-2.5">
          {rows.map((row) => {
            const pillTone =
              row.state === 'ok'
                ? 'bg-[#E5F2EC] text-[#1F6B48]'
                : row.state === 'warn'
                  ? 'bg-[#F7EFE1] text-[#9A6316]'
                  : row.state === 'fail'
                    ? 'bg-[#F8E8E8] text-[#9E2A2B]'
                    : 'bg-[#E7EEF6] text-[#1D3557]';
            const pillLabel =
              row.state === 'ok'
                ? 'OK'
                : row.state === 'warn'
                  ? 'WARN'
                  : row.state === 'fail'
                    ? 'ERR'
                    : '...';
            return (
              <div
                key={row.key}
                className="rounded-xl bg-[#F2F0EA] px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-[#181A1F]">{row.label}</div>
                  <div className="text-xs text-[#4E5563] mt-0.5 break-words">{row.detail}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {row.key === 'audio' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (playDiagnosticChime()) {
                          setAudioPlayed(true);
                          window.setTimeout(() => setAudioPlayed(false), 1800);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] text-[#1D3557] text-xs font-semibold cursor-pointer hover:bg-[#E7EEF6]"
                    >
                      {audioPlayed ? t.diag.audioPlayed : t.diag.audioTestBtn}
                    </button>
                  )}
                  <span className={`font-mono-tabular text-[11px] font-bold px-2.5 py-1 rounded-md ${pillTone}`}>
                    {pillLabel}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={running}
            onClick={() => void runDiagnostics()}
            className="btn-secondary min-h-[42px] text-xs sm:text-sm px-4"
          >
            {t.diag.retestBtn}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-primary min-h-[42px] text-xs sm:text-sm px-5"
          >
            {t.app.close}
          </button>
        </div>
      </div>
    </Modal>
  );
};
