import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { quizService } from '../services/quizService';

interface AdminLockOverlayProps {
  adminEmail: string;
  onUnlocked: () => void;
  onForceSignOut: () => void;
}

const MAX_PIN_ATTEMPTS = 3;

export const AdminLockOverlay: React.FC<AdminLockOverlayProps> = ({
  adminEmail,
  onUnlocked,
  onForceSignOut,
}) => {
  const { t, errorText } = useI18n();
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState(MAX_PIN_ATTEMPTS);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const submitPin = async (code: string) => {
    const clean = code.replace(/[^0-9]/g, '');
    if (clean.length < 4 || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const ok = await quizService.verifyAdminQuickPin(clean);
      if (ok) {
        setPin('');
        onUnlocked();
        return;
      }
      const nextLeft = attemptsLeft - 1;
      setPin('');
      if (nextLeft <= 0) {
        onForceSignOut();
        return;
      }
      setAttemptsLeft(nextLeft);
      setError(t.securityGates.lockWrongPin.replace('{left}', String(nextLeft)));
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } catch (err) {
      setError(errorText(err));
      setPin('');
    } finally {
      setVerifying(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPin(pin);
  };

  const handleDigitClick = (digit: string) => {
    if (verifying || pin.length >= 6) return;
    setPin((prev) => `${prev}${digit}`);
    setError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-lock-screen-title"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#181A1F]/70 backdrop-blur-md no-print"
    >
      <div className="sheet rounded-2xl w-full max-w-sm p-6 sm:p-7 space-y-5">
        <div className="text-center space-y-2">
          <span className="w-12 h-12 mx-auto rounded-2xl bg-[#E7EEF6] text-[#1D3557] inline-flex items-center justify-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="4" y="11" width="16" height="10" rx="2.5" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
          <h2
            id="admin-lock-screen-title"
            className="font-academic text-xl sm:text-2xl font-semibold text-[#181A1F]"
          >
            {t.securityGates.lockOverlayTitle}
          </h2>
          <p className="text-xs text-[#767D8A] font-mono-tabular truncate">{adminEmail}</p>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <input
            ref={inputRef}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
              setError(null);
            }}
            placeholder="••••"
            aria-label={t.securityGates.pinFieldLabel}
            className="field-input font-mono-tabular text-center text-2xl tracking-[0.45em] py-3"
          />

          {/* Compact Tactile Keypad for Classroom Touchscreens */}
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                disabled={verifying}
                onClick={() => handleDigitClick(d)}
                className="surface-subtle hover:bg-[#E5E2D9] rounded-xl py-2.5 font-mono-tabular text-base font-semibold text-[#181A1F] cursor-pointer transition-colors"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              disabled={verifying}
              onClick={() => setPin('')}
              className="surface-subtle hover:bg-[#E5E2D9] rounded-xl py-2.5 text-xs font-semibold text-[#4E5563] cursor-pointer transition-colors"
            >
              {t.appearance.footerLinkClearBtn}
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={() => handleDigitClick('0')}
              className="surface-subtle hover:bg-[#E5E2D9] rounded-xl py-2.5 font-mono-tabular text-base font-semibold text-[#181A1F] cursor-pointer transition-colors"
            >
              0
            </button>
            <button
              type="button"
              disabled={verifying || pin.length === 0}
              onClick={() => setPin((prev) => prev.slice(0, -1))}
              className="surface-subtle hover:bg-[#E5E2D9] rounded-xl py-2.5 text-xs font-semibold text-[#4E5563] cursor-pointer transition-colors disabled:opacity-40"
            >
              {t.app.back}
            </button>
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-[#F8E8E8] text-[#9E2A2B] px-3.5 py-2.5 text-xs text-center font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={verifying || pin.length < 4}
            className="btn-primary w-full py-2.5 text-sm"
          >
            {verifying ? t.app.loading : t.securityGates.lockUnlockBtn}
          </button>
        </form>

        <div className="text-center pt-1">
          <button
            type="button"
            onClick={onForceSignOut}
            className="btn-ghost text-xs text-[#9E2A2B] hover:bg-[#F8E8E8]"
          >
            {t.app.signOut}
          </button>
        </div>
      </div>
    </div>
  );
};
