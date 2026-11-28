import React, { useEffect, useState } from 'react';
import { I18nProvider } from './i18n';
import { ThemeProvider } from './lib/theme';
import type { AdminUser, JoinSessionResult } from './types/quiz';
import { quizService } from './services/quizService';
import { AppHeader, type AppRoute } from './components/AppHeader';
import { BrandLoader } from './components/BrandLoader';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { JoinPage } from './pages/JoinPage';
import { PracticePage } from './pages/PracticePage';
import { LivePlayPage } from './pages/LivePlayPage';
import { LiveDisplayPage } from './pages/LiveDisplayPage';
import { SessionRoomPage } from './pages/SessionRoomPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminLayout } from './pages/admin/AdminLayout';

const SAVED_SESSION_KEY = 'cspu_finals_student_session';

function readDisplayPinFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/live\/display\/(\d{6})\/?$/);
  return m ? m[1] : null;
}

function readInitialRoute(): AppRoute {
  const p = window.location.pathname;
  if (p.startsWith('/admin')) return 'admin';
  if (p.startsWith('/practice')) return 'practice';
  if (p.startsWith('/live')) return 'live';
  return 'student';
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
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [displayPin, setDisplayPin] = useState<string | null>(() =>
    readDisplayPinFromPath(window.location.pathname)
  );
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [savedSession, setSavedSession] = useState<JoinSessionResult | null>(readSavedStudentSession);
  const [activeStudentSession, setActiveStudentSession] = useState<JoinSessionResult | null>(null);
  const [selectedPracticeQuizId, setSelectedPracticeQuizId] = useState<string | null>(null);
  const [hasBottomDock, setHasBottomDock] = useState(false);
  const [liveFullScreen, setLiveFullScreen] = useState(false);

  useEffect(() => {
    const onPop = () => {
      setDisplayPin(readDisplayPinFromPath(window.location.pathname));
      setRoute(readInitialRoute());
    };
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

  const navigate = (target: AppRoute) => {
    setDisplayPin(null);
    setLiveFullScreen(false);
    if (target !== 'practice') {
      setSelectedPracticeQuizId(null);
    }
    if (target !== 'student') {
      setActiveStudentSession(null);
    }
    setRoute(target);
    const nextPath =
      target === 'admin'
        ? '/admin'
        : target === 'practice'
          ? '/practice'
          : target === 'live'
            ? '/live'
            : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  };

  // Dedicated full-screen projector display route (/live/display/:pin)
  if (displayPin) {
    return (
      <LiveDisplayPage
        pin={displayPin}
        onExit={() => navigate('admin')}
      />
    );
  }

  const handleOpenPracticeQuiz = (quizId: string) => {
    setSelectedPracticeQuizId(quizId);
    setRoute('practice');
    if (window.location.pathname !== '/practice') {
      window.history.pushState({}, '', '/practice');
    }
    window.scrollTo(0, 0);
  };

  const handleJoined = (result: JoinSessionResult) => {
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(result));
    setSavedSession(result);
    setActiveStudentSession(result);
  };

  const handleLeaveRoom = () => {
    setActiveStudentSession(null);
    setHasBottomDock(false);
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

  const hideChrome = route === 'live' && liveFullScreen;

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#181A1F]">
      {!hideChrome && (
        <AppHeader
          route={route}
          onNavigate={navigate}
          adminUser={adminUser}
          onAdminSignOut={() => void handleAdminSignOut()}
        />
      )}

      {route === 'student' ? (
        activeStudentSession ? (
          <SessionRoomPage
            sessionInfo={activeStudentSession}
            onLeave={handleLeaveRoom}
            onActiveDockChange={setHasBottomDock}
          />
        ) : (
          <JoinPage
            savedSession={savedSession}
            onResumeSaved={() => {
              if (savedSession) setActiveStudentSession(savedSession);
            }}
            onClearSaved={handleClearSaved}
            onJoined={handleJoined}
            onOpenPracticeQuiz={handleOpenPracticeQuiz}
            onOpenAllPractice={() => navigate('practice')}
          />
        )
      ) : route === 'practice' ? (
        <PracticePage
          initialQuizId={selectedPracticeQuizId}
          onClearInitialQuiz={() => setSelectedPracticeQuizId(null)}
          onActiveDockChange={setHasBottomDock}
        />
      ) : route === 'live' ? (
        <LivePlayPage onFullScreenModeChange={setLiveFullScreen} />
      ) : !authChecked ? (
        <div className="max-w-md mx-auto py-20">
          <BrandLoader size="md" />
        </div>
      ) : adminUser ? (
        <AdminLayout />
      ) : (
        <AdminLoginPage onSignedIn={(user) => setAdminUser(user)} />
      )}

      {!hideChrome && <ScrollToTopButton hasBottomDock={hasBottomDock} />}
    </div>
  );
};

export const App: React.FC = () => (
  <ThemeProvider>
    <I18nProvider>
      <AppShell />
    </I18nProvider>
  </ThemeProvider>
);

export default App;
