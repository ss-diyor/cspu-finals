import React, { useState } from 'react';
import { useI18n } from '../i18n';
import type { AdminUser } from '../types/quiz';
import { quizService } from '../services/quizService';

interface AdminLoginPageProps {
  onSignedIn: (user: AdminUser) => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({ onSignedIn }) => {
  const { t, errorText } = useI18n();
  const [email, setEmail] = useState(quizService.isDemo ? 'admin@cspu.uz' : '');
  const [password, setPassword] = useState(quizService.isDemo ? 'demo-access' : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const user = await quizService.signInAdmin(email, password);
      onSignedIn(user);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="max-w-md mx-auto px-4 sm:px-6 pt-8 pb-16">
      <div className="sheet rounded-lg p-6 sm:p-9">
        <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
          {t.admin.loginHeading}
        </h1>
        <p className="text-sm text-[#4E5563] leading-relaxed mt-2">{t.admin.loginLead}</p>

        {quizService.isDemo && (
          <div className="mt-4 rounded-md bg-[#F7EFE1] text-[#9A6316] px-4 py-3 text-xs">
            {t.admin.demoLoginHint}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
            >
              {t.admin.emailLabel}
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium uppercase tracking-wider text-[#4E5563] mb-2"
            >
              {t.admin.passwordLabel}
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field-input"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-md bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary w-full py-3">
            {loading ? t.admin.loggingIn : t.admin.loginButton}
          </button>
        </form>
      </div>
    </main>
  );
};
