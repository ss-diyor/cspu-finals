import React, { useEffect, useState } from 'react';
import { I18nProvider } from './i18n';
import type { AdminUser, JoinSessionResult } from './types/quiz';
import { quizService } from './services/quizService';
import { AppHeader } from './components/AppHeader';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { JoinPage } from './pages/JoinPage';
import { SessionRoomPage } from './pages/SessionRoomPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminLayout } from './pages/admin/AdminLayout';

const SAVED_SESSION_KEY = 'cspu_finals_student_session';

function readInitialRoute(): 'student' | 'admin' {
  return window.location.pathname.startsWith('/admin') ? 'admin' : 'student';
}

function readSavedStudentSession(): JoinSessionResult | null {
  try {
    const raw = localStorage.getItem(SAVED_SESSION_KEY);
    return raw ? (JSON.parse(raw) as JoinSessionResult) : null;
  } catch {
    return null;
  }
}

const AppShell: React.FC = () => {
  const [route, setRoute] = useState<'student' | 'admin'>(readInitialRoute);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [savedSession, setSavedSession] = useState<JoinSessionResult | null>(readSavedStudentSession);
  const [activeStudentSession, setActiveStudentSession] = useState<JoinSessionResult | null>(null);

  useEffect(() => {
    const onPop = () => setRoute(readInitialRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    let mounted = true;
    void quizService.getAdminUser().then((user) => {
      if (mounted) {
        setAdminUser(user);
        setAuthChecked(true);
      }
    });
    const unsub = quizService.onAuthChange((user) => {
      setAdminUser(user);
      setAuthChecked(true);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const navigate = (target: 'student' | 'admin') => {
    setRoute(target);
    const nextPath = target === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  };

  const handleJoined = (result: JoinSessionResult) => {
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(result));
    setSavedSession(result);
    setActiveStudentSession(result);
  };

  const handleLeaveRoom = () => {
    setActiveStudentSession(null);
  };

  const handleClearSaved = () => {
    localStorage.removeItem(SAVED_SESSION_KEY);
    setSavedSession(null);
    setActiveStudentSession(null);
  };

  const handleAdminSignOut = async () => {
    await quizService.signOutAdmin();
    setAdminUser(null);
  };

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#181A1F]">
      <AppHeader
        route={route}
        onNavigate={navigate}
        adminUser={adminUser}
        onAdminSignOut={() => void handleAdminSignOut()}
      />

      {route === 'student' ? (
        activeStudentSession ? (
          <SessionRoomPage sessionInfo={activeStudentSession} onLeave={handleLeaveRoom} />
        ) : (
          <JoinPage
            savedSession={savedSession}
            onResumeSaved={() => {
              if (savedSession) setActiveStudentSession(savedSession);
            }}
            onClearSaved={handleClearSaved}
            onJoined={handleJoined}
          />
        )
      ) : !authChecked ? (
        <div className="max-w-md mx-auto py-20 text-center text-sm text-[#767D8A]">...</div>
      ) : adminUser ? (
        <AdminLayout />
      ) : (
        <AdminLoginPage onSignedIn={(user) => setAdminUser(user)} />
      )}

      <ScrollToTopButton />
    </div>
  );
};

export const App: React.FC = () => (
  <I18nProvider>
    <AppShell />
  </I18nProvider>
);

export default App;
