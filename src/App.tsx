import React, { useEffect, useState } from 'react';
import { I18nProvider } from './i18n';
import { ThemeProvider } from './lib/theme';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_PORTAL_PATH,
  isAdminRoutePath,
  isDecoyAdminPath,
  setAdminNoIndexMeta,
} from './lib/adminSecurity';
import type { AdminUser, JoinSessionResult } from './types/quiz';
import { quizService } from './services/quizService';
import { AppHeader, type AppRoute } from './components/AppHeader';
import { BrandLoader } from './components/BrandLoader';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { JoinPage } from './pages/JoinPage';
import { PracticePage } from './pages/PracticePage';
import { LivePlayPage } from './pages/LivePlayPage';
import { LiveDisplayPage } from './pages/LiveDisplayPage';
import { ContactPage } from './pages/ContactPage';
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
  if (isAdminRoutePath(p)) return 'admin';
  if (p.startsWith('/practice')) return 'practice';
  if (p.startsWith('/live')) return 'live';
  if (p.startsWith('/contact')) return 'contact';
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
  const [idleLogoutNotice, setIdleLogoutNotice] = useState(false);

  const [savedSession, setSavedSession] = useState<JoinSessionResult | null>(readSavedStudentSession);
  const [activeStudentSession, setActiveStudentSession] = useState<JoinSessionResult | null>(null);
  const [selectedPracticeQuizId, setSelectedPracticeQuizId] = useState<string | null>(null);
  const [hasBottomDock, setHasBottomDock] = useState(false);
  const [liveFullScreen, setLiveFullScreen] = useState(false);

  // Stealth decoy handling: when a custom VITE_ADMIN_PATH is configured, visiting /admin silently normalizes to /
  useEffect(() => {
    if (isDecoyAdminPath(window.location.pathname)) {
      window.history.replaceState({}, '', '/');
    }
  }, []);

  // Inject noindex/nofollow meta while on the admin portal route
  useEffect(() => {
    setAdminNoIndexMeta(route === 'admin');
    return () => setAdminNoIndexMeta(false);
  }, [route]);

  useEffect(() => {
    const onPop = () => {
      if (isDecoyAdminPath(window.location.pathname)) {
        window.history.replaceState({}, '', '/');
      }
      setDisplayPin(readDisplayPinFromPath(window.location.pathname));
      setRoute(readInitialRoute());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Automatic idle sign-out for logged-in administrators (classroom computer protection)
  useEffect(() => {
    if (!adminUser) return;
    let timerId = 0;

    const triggerIdleLogout = () => {
      void quizService
        .logAdminSignInAttempt({
          email: adminUser.email,
          action: 'signout_idle',
          outcome: 'info',
          reason: 'IDLE_TIMEOUT',
        })
        .finally(() =>
          quizService.signOutAdmin('local').finally(() => {
            setAdminUser(null);
            setIdleLogoutNotice(true);
          })
        );
    };

    let lastReset = 0;
    const resetTimer = () => {
      const now = Date.now();
      if (now - lastReset < 1000 && timerId !== 0) return;
      lastReset = now;
      window.clearTimeout(timerId);
      timerId = window.setTimeout(triggerIdleLogout, ADMIN_IDLE_TIMEOUT_MS);
    };

    resetTimer();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [adminUser]);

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
        ? ADMIN_PORTAL_PATH
        : target === 'practice'
          ? '/practice'
          : target === 'live'
            ? '/live'
            : target === 'contact'
              ? '/contact'
              : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  };

  const isFullyAuthenticatedAdmin = Boolean(adminUser && !adminUser.mfaRequired);

  // Dedicated full-screen projector display route (/live/display/:pin)
  if (displayPin) {
    return (
      <LiveDisplayPage
        pin={displayPin}
        onExit={() => navigate(isFullyAuthenticatedAdmin ? 'admin' : 'live')}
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

  const handleOpenLiveArena = (pin?: string) => {
    setDisplayPin(null);
    setLiveFullScreen(false);
    setSelectedPracticeQuizId(null);
    setActiveStudentSession(null);
    const cleanPin = pin ? pin.replace(/[^0-9]/g, '').slice(0, 6) : '';
    const nextUrl = cleanPin ? `/live?pin=${cleanPin}` : '/live';
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
    setRoute('live');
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
    await quizService.signOutAdmin('local');
    setAdminUser(null);
    setIdleLogoutNotice(false);
  };

  const hideChrome = route === 'live' && liveFullScreen;

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#181A1F]">
      {!hideChrome && (
        <AppHeader
          route={route}
          onNavigate={navigate}
          adminUser={isFullyAuthenticatedAdmin ? adminUser : null}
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
            onOpenLiveArena={handleOpenLiveArena}
            onOpenContact={() => navigate('contact')}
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
      ) : route === 'contact' ? (
        <ContactPage />
      ) : !authChecked ? (
        <div className="max-w-md mx-auto py-20">
          <BrandLoader size="md" />
        </div>
      ) : isFullyAuthenticatedAdmin && adminUser ? (
        <AdminLayout
          adminUser={adminUser}
          onSignedOut={() => {
            setAdminUser(null);
            setIdleLogoutNotice(false);
          }}
        />
      ) : (
        <AdminLoginPage
          pendingMfaUser={adminUser?.mfaRequired ? adminUser : null}
          idleLogoutNotice={idleLogoutNotice}
          onSignedIn={(user) => {
            setIdleLogoutNotice(false);
            setAdminUser(user);
          }}
          onCancelMfa={() => void handleAdminSignOut()}
        />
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
