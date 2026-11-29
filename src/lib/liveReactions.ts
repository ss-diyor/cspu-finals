import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';

export const LIVE_REACTION_KINDS = ['like', 'clap', 'heart', 'laugh', 'think'] as const;
export type LiveReactionKind = (typeof LIVE_REACTION_KINDS)[number];

export interface LiveReactionPayload {
  id: string;
  kind: LiveReactionKind;
  nickname: string;
  avatar: number;
  ts: number;
}

export interface FloatingLiveReaction extends LiveReactionPayload {
  /** Horizontal offset percentage within the lane (0..100) */
  laneOffsetPct: number;
  /** Which vertical margin side to float on ('right' for quiz/all, or 'left' | 'right' in lobby) */
  side: 'left' | 'right';
  /** Horizontal sway amplitude in px (-26..26) */
  swayPx: number;
  /** Rise duration in ms */
  durationMs: number;
  /** Slight tilt in degrees (-10..10) */
  tiltDeg: number;
}

const LOCAL_BC_NAME = 'cspu_finals_live_reactions_v1';
const MAX_ACTIVE_REACTIONS = 28;
const SENDER_COOLDOWN_MS = 420;

function isReactionKind(value: unknown): value is LiveReactionKind {
  return (
    typeof value === 'string' &&
    (LIVE_REACTION_KINDS as readonly string[]).includes(value)
  );
}

function normalizePin(pin: string | null | undefined): string {
  return (pin ?? '').replace(/[^0-9]/g, '');
}

function channelTopicForPin(cleanPin: string): string {
  return `live-reactions-${cleanPin}`;
}

function parseReactionPayload(raw: unknown): LiveReactionPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nested =
    obj.payload && typeof obj.payload === 'object'
      ? (obj.payload as Record<string, unknown>)
      : obj;

  if (!isReactionKind(nested.kind)) return null;
  const id =
    typeof nested.id === 'string' && nested.id.length > 0
      ? nested.id
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const nickname =
    typeof nested.nickname === 'string' ? nested.nickname.trim().slice(0, 22) : '';
  const avatar = typeof nested.avatar === 'number' && Number.isFinite(nested.avatar) ? nested.avatar : 0;
  const ts = typeof nested.ts === 'number' && Number.isFinite(nested.ts) ? nested.ts : Date.now();
  return { id, kind: nested.kind, nickname, avatar, ts };
}

/**
 * Student-side lightweight reaction sender.
 * Sends via Supabase Realtime REST Broadcast (httpSend with automatic send fallback)
 * WITHOUT subscribing the phone to the broadcast channel — eliminating N-to-N fanout
 * across 60-150 phones while delivering reactions to Host & Projector in <100ms.
 * Also mirrors over local BroadcastChannel for instant demo / same-browser testing.
 */
export function useLiveReactionSender(pin: string | null | undefined) {
  const cleanPin = normalizePin(pin);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const transportModeRef = useRef<'http' | 'rest' | 'ws'>('http');
  const wsSubscribedRef = useRef(false);
  const lastSentAtRef = useRef(0);

  useEffect(() => {
    transportModeRef.current = 'http';
    wsSubscribedRef.current = false;
    if (!cleanPin || !isSupabaseConfigured || !supabase) {
      channelRef.current = null;
      return;
    }

    // Ensure Realtime client has populated the anon/session token before REST broadcast calls
    void supabase.realtime.setAuth();

    const ch = supabase.channel(channelTopicForPin(cleanPin), {
      config: { broadcast: { self: false, ack: false } },
    });
    channelRef.current = ch;

    return () => {
      channelRef.current = null;
      wsSubscribedRef.current = false;
      if (supabase) {
        void supabase.removeChannel(ch);
      }
    };
  }, [cleanPin]);

  const sendReaction = useCallback(
    (kind: LiveReactionKind, nickname: string, avatar: number): boolean => {
      if (!cleanPin) return false;
      const now = Date.now();
      if (now - lastSentAtRef.current < SENDER_COOLDOWN_MS) {
        return false;
      }
      lastSentAtRef.current = now;

      const payload: LiveReactionPayload = {
        id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        nickname: nickname.trim().slice(0, 22),
        avatar,
        ts: now,
      };

      // Local same-browser mirror (instant in Demo Mode & local multi-tab testing)
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const bc = new BroadcastChannel(LOCAL_BC_NAME);
          bc.postMessage({ pin: cleanPin, payload });
          bc.close();
        } catch {
          // ignore BroadcastChannel failures in restricted environments
        }
      }

      // Production real-time delivery via Supabase Realtime Broadcast (zero DB writes)
      const ch = channelRef.current;
      if (ch && isSupabaseConfigured) {
        const sendViaWs = () => {
          if (!wsSubscribedRef.current) {
            wsSubscribedRef.current = true;
            ch.subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                void ch.send({ type: 'broadcast', event: 'reaction', payload });
              }
            });
          } else {
            void ch.send({ type: 'broadcast', event: 'reaction', payload });
          }
        };

        const sendViaRest = () => {
          void ch.send({ type: 'broadcast', event: 'reaction', payload }).then((res) => {
            if (res !== 'ok') {
              transportModeRef.current = 'ws';
              sendViaWs();
            }
          });
        };

        if (transportModeRef.current === 'http' && typeof ch.httpSend === 'function') {
          void ch.httpSend('reaction', payload).catch(() => {
            transportModeRef.current = 'rest';
            sendViaRest();
          });
        } else if (transportModeRef.current === 'rest') {
          sendViaRest();
        } else {
          sendViaWs();
        }
      }

      return true;
    },
    [cleanPin]
  );

  return { sendReaction };
}

/**
 * Host & Projector real-time reaction receiver.
 * Subscribes to the game's broadcast topic and produces bounded, auto-expiring
 * floating reactions that stay buttery-smooth 60fps even with 150 active students.
 */
export function useLiveReactionFeed(pin: string | null | undefined): FloatingLiveReaction[] {
  const cleanPin = normalizePin(pin);
  const [reactions, setReactions] = useState<FloatingLiveReaction[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());
  const sideCounterRef = useRef(0);

  const pushReaction = useCallback((raw: unknown) => {
    const parsed = parseReactionPayload(raw);
    if (!parsed) return;
    if (seenIdsRef.current.has(parsed.id)) return;
    seenIdsRef.current.add(parsed.id);

    // Keep deduplication set bounded
    if (seenIdsRef.current.size > 200) {
      const first = seenIdsRef.current.values().next().value;
      if (first) seenIdsRef.current.delete(first);
    }

    sideCounterRef.current += 1;
    const durationMs = 2400 + Math.floor(Math.random() * 550);
    const item: FloatingLiveReaction = {
      ...parsed,
      laneOffsetPct: 6 + Math.floor(Math.random() * 82),
      side: sideCounterRef.current % 2 === 0 ? 'left' : 'right',
      swayPx: Math.round((Math.random() - 0.5) * 44),
      durationMs,
      tiltDeg: Math.round((Math.random() - 0.5) * 18),
    };

    setReactions((prev) => {
      const next = prev.length >= MAX_ACTIVE_REACTIONS ? prev.slice(prev.length - (MAX_ACTIVE_REACTIONS - 1)) : prev;
      return [...next, item];
    });

    const timer = window.setTimeout(() => {
      timersRef.current.delete(item.id);
      setReactions((prev) => prev.filter((r) => r.id !== item.id));
    }, durationMs + 140);
    timersRef.current.set(item.id, timer);
  }, []);

  useEffect(() => {
    setReactions([]);
    seenIdsRef.current.clear();
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current.clear();

    if (!cleanPin) return;

    let sbChannel: RealtimeChannel | null = null;
    if (isSupabaseConfigured && supabase) {
      sbChannel = supabase
        .channel(channelTopicForPin(cleanPin), {
          config: { broadcast: { self: false, ack: false } },
        })
        .on('broadcast', { event: 'reaction' }, (msg) => {
          pushReaction(msg);
        })
        .subscribe();
    }

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(LOCAL_BC_NAME);
        bc.onmessage = (ev) => {
          const data = ev.data as { pin?: string; payload?: unknown } | null;
          if (data?.pin === cleanPin && data.payload) {
            pushReaction(data.payload);
          }
        };
      } catch {
        bc = null;
      }
    }

    const activeTimers = timersRef.current;
    return () => {
      if (sbChannel && supabase) {
        void supabase.removeChannel(sbChannel);
      }
      if (bc) {
        bc.close();
      }
      activeTimers.forEach((t) => window.clearTimeout(t));
      activeTimers.clear();
    };
  }, [cleanPin, pushReaction]);

  return reactions;
}
