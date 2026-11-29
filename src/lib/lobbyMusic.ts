import { useCallback, useEffect, useRef, useState } from 'react';

const LOBBY_MUSIC_URL = '/audio/lobby-music.mp3';
const TARGET_VOLUME = 0.58;
const FADE_IN_MS = 500;
const FADE_OUT_MS = 650;
const CHANNEL_NAME = 'cspu_finals_lobby_music_sync';

interface UseLobbyMusicOptions {
  /** True only while phase === 'lobby' */
  active: boolean;
  /** Controlled by user's sound on/off toggle */
  enabled: boolean;
  /** Current 6-digit Live Arena PIN */
  pin: string;
  /** Projector takes audio priority over Host tab when both are open in the same browser */
  role: 'display' | 'host';
}

export interface UseLobbyMusicResult {
  isPlaying: boolean;
  autoplayBlocked: boolean;
  yieldedToProjector: boolean;
  retryPlay: () => void;
}

/**
 * Plays /audio/lobby-music.mp3 in seamless loop during Live Arena Lobby on Projector/Host.
 * Features smooth volume fade-in/fade-out, autoplay recovery, and BroadcastChannel
 * coordination so opening both Host Console and Projector on one computer never echoes.
 */
export function useLobbyMusic({
  active,
  enabled,
  pin,
  role,
}: UseLobbyMusicOptions): UseLobbyMusicResult {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [yieldedToProjector, setYieldedToProjector] = useState(false);

  const clearFade = useCallback(() => {
    if (fadeTimerRef.current !== null) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const ensureAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const el = new Audio(LOBBY_MUSIC_URL);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const fadeTo = useCallback(
    (audio: HTMLAudioElement, target: number, durationMs: number, pauseAfter = false) => {
      clearFade();
      const startVol = audio.volume;
      const startTime = performance.now();
      fadeTimerRef.current = window.setInterval(() => {
        const p = Math.min(1, (performance.now() - startTime) / Math.max(1, durationMs));
        audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * p));
        if (p >= 1) {
          clearFade();
          if (pauseAfter) {
            audio.pause();
            audio.currentTime = 0;
            setIsPlaying(false);
          }
        }
      }, 28);
    },
    [clearFade]
  );

  // Coordinate Projector vs Host tabs on the same browser to prevent double-audio echo
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined' || !pin) {
      setYieldedToProjector(false);
      return;
    }

    const bc = new BroadcastChannel(CHANNEL_NAME);

    if (role === 'display') {
      const announce = () => {
        if (active && enabled) {
          bc.postMessage({ type: 'display_alive', pin });
        } else {
          bc.postMessage({ type: 'display_stopped', pin });
        }
      };
      announce();
      const beat = window.setInterval(announce, 1200);
      bc.onmessage = (ev) => {
        const msg = ev.data as { type?: string; pin?: string } | null;
        if (msg?.type === 'host_ping' && msg.pin === pin && active && enabled) {
          bc.postMessage({ type: 'display_alive', pin });
        }
      };
      return () => {
        window.clearInterval(beat);
        bc.postMessage({ type: 'display_stopped', pin });
        bc.close();
      };
    }

    // Host tab listens for active Projector heartbeat
    let staleTimer: number | null = null;
    const markYielded = () => {
      setYieldedToProjector(true);
      if (staleTimer !== null) window.clearTimeout(staleTimer);
      staleTimer = window.setTimeout(() => {
        setYieldedToProjector(false);
        staleTimer = null;
      }, 2600);
    };

    bc.onmessage = (ev) => {
      const msg = ev.data as { type?: string; pin?: string } | null;
      if (!msg || msg.pin !== pin) return;
      if (msg.type === 'display_alive') {
        markYielded();
      } else if (msg.type === 'display_stopped') {
        if (staleTimer !== null) {
          window.clearTimeout(staleTimer);
          staleTimer = null;
        }
        setYieldedToProjector(false);
      }
    };

    bc.postMessage({ type: 'host_ping', pin });

    return () => {
      if (staleTimer !== null) window.clearTimeout(staleTimer);
      bc.close();
    };
  }, [active, enabled, pin, role]);

  const shouldPlay = active && enabled && !(role === 'host' && yieldedToProjector);

  const startPlayback = useCallback(() => {
    const audio = ensureAudio();
    if (!audio.paused) {
      setAutoplayBlocked(false);
      setIsPlaying(true);
      if (audio.volume < TARGET_VOLUME) {
        fadeTo(audio, TARGET_VOLUME, FADE_IN_MS, false);
      }
      return;
    }

    audio.volume = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          setAutoplayBlocked(false);
          setIsPlaying(true);
          fadeTo(audio, TARGET_VOLUME, FADE_IN_MS, false);
        })
        .catch(() => {
          setAutoplayBlocked(true);
          setIsPlaying(false);
        });
    } else {
      setAutoplayBlocked(false);
      setIsPlaying(true);
      fadeTo(audio, TARGET_VOLUME, FADE_IN_MS, false);
    }
  }, [ensureAudio, fadeTo]);

  useEffect(() => {
    if (shouldPlay) {
      startPlayback();
    } else {
      setAutoplayBlocked(false);
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        fadeTo(audio, 0, FADE_OUT_MS, true);
      } else {
        clearFade();
        setIsPlaying(false);
      }
    }
  }, [shouldPlay, startPlayback, fadeTo, clearFade]);

  // If browser blocked autoplay on fresh tab load, auto-start on the very first click/keypress
  useEffect(() => {
    if (!shouldPlay || !autoplayBlocked) return;
    const unlock = () => {
      startPlayback();
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [shouldPlay, autoplayBlocked, startPlayback]);

  // Clean up audio element on unmount
  useEffect(() => {
    return () => {
      clearFade();
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.src = '';
        audioRef.current = null;
      }
    };
  }, [clearFade]);

  const retryPlay = useCallback(() => {
    if (shouldPlay) {
      startPlayback();
    }
  }, [shouldPlay, startPlayback]);

  return { isPlaying, autoplayBlocked, yieldedToProjector, retryPlay };
}
