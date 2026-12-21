import React, { useCallback, useEffect, useState } from 'react';
import { I18nProvider } from './i18n';
import { ThemeProvider } from './lib/theme';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_PORTAL_PATH,
  isAdminRoutePath,
  isDecoyAdminPath,
  setAdminNoIndexMeta,
} from './lib/adminSecurity';
import type {
  AdminUser,
  AnnouncementBannerConfig,
  JoinSessionResult,
  SiteAppearanceConfig,
} from './types/quiz';
import { quizService } from './services/quizService';
import { DEFAULT_ANNOUNCEMENT_BANNER } from './lib/backupAndRoster';
import {
  applyBrandAccentToDocument,
  DEFAULT_SITE_APPEARANCE,
  normalizeSiteAppearance,
  resolveEffectiveButtonCapStyle,
} from './lib/siteAppearance';
import { AppHeader, type AppRoute } from './components/AppHeader';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { ExamCountdownBar } from './components/ExamCountdownBar';
import { ImportantNoticeModal } from './components/ImportantNoticeModal';
import { MaintenanceScreen } from './components/MaintenanceScreen';
import { BrandLoader } from './components/BrandLoader';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { SeasonalOverlay } from './components/SeasonalOverlay';
import { SnowCapsProvider } from './components/SnowCap';
import { JoinPage } from './pages/JoinPage';
import { PracticePage } from './pages/PracticePage';
import { LivePlayPage } from './pages/LivePlayPage';
import { LiveDisplayPage } from './pages/LiveDisplayPage';
import { ContactPage } from './pages/ContactPage';
import { VerifyCertificatePage } from './pages/VerifyCertificatePage';
import { LegalPage } from './pages/LegalPage';
import { BackupHomePage } from './pages/BackupHomePage';
import { ApproveLoginPage } from './pages/ApproveLoginPage';
import { StudentProfilePage } from './pages/StudentProfilePage';
import { SessionRoomPage } from './pages/SessionRoomPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminLayout } from './pages/admin/AdminLayout';

const SAVED_SESSION_KEY = 'cspu_finals_student_session';

function readDisplayPinFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/live\/display\/(\d{6})\/?$/);
  return m ? m[1] : null;
}

function readVerifySerialFromLocation(): string | null {
  const m = window.location.pathname.match(/^\/verify\/([^/]+)\/?$/);
  if (m) {
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return m[1];
    }
  }
  if (window.location.pathname.startsWith('/verify')) {
    const qp = new URLSearchParams(window.location.search).get('serial');
    return qp ? qp.trim() : null;
  }
  return null;
}

function readInitialRoute(): AppRoute {
  const p = window.location.pathname;
  if (isAdminRoutePath(p)) return 'admin';
  if (p.startsWith('/practice')) return 'practice';
  if (p.startsWith('/live')) return 'live';
  if (p.startsWith('/profile')) return 'profile';
  if (p.startsWith('/contact')) return 'contact';
  if (p.startsWith('/verify')) return 'verify';
  if (p.startsWith('/privacy')) return 'privacy';
  if (p.startsWith('/terms')) return 'terms';
  if (p.startsWith('/backup')) return 'backup';
  if (p.startsWith('/approve-login')) return 'approve_login';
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
  const [verifySerial, setVerifySerial] = useState<string | null>(() =>
    readVerifySerialFromLocation()
  );
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [idleLogoutNotice, setIdleLogoutNotice] = useState(false);

  const [savedSession, setSavedSession] = useState<JoinSessionResult | null>(readSavedStudentSession);
  const [activeStudentSession, setActiveStudentSession] = useState<JoinSessionResult | null>(null);
  const [selectedPracticeQuizId, setSelectedPracticeQuizId] = useState<string | null>(null);
  const [pendingOtpOpen, setPendingOtpOpen] = useState(false);
  const [otpCloseRequest, setOtpCloseRequest] = useState(0);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [hasBottomDock, setHasBottomDock] = useState(false);
  const [liveFullScreen, setLiveFullScreen] = useState(false);
  const [practiceTestActive, setPracticeTestActive] = useState(false);
  const [liveGameJoined, setLiveGameJoined] = useState(false);
  const [adminSidebarOffsetPx, setAdminSidebarOffsetPx] = useState(0);
  const [snowfallEnabled, setSnowfallEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cspu_finals_snowfall_enabled_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [snowfallBusy, setSnowfallBusy] = useState<boolean>(false);
  const [snowCapsEnabled, setSnowCapsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cspu_finals_snow_caps_enabled_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [snowCapsDbReady, setSnowCapsDbReady] = useState<boolean>(false);
  const [snowCapsBusy, setSnowCapsBusy] = useState<boolean>(false);
  const [announcement, setAnnouncement] = useState<AnnouncementBannerConfig>(
    DEFAULT_ANNOUNCEMENT_BANNER
  );
  const [announcementDbReady, setAnnouncementDbReady] = useState<boolean>(false);
  const [announcementBusy, setAnnouncementBusy] = useState<boolean>(false);
  const [appearance, setAppearance] = useState<SiteAppearanceConfig>(() => {
    try {
      const raw = localStorage.getItem('cspu_finals_site_appearance_v1');
      if (raw) return normalizeSiteAppearance(JSON.parse(raw));
    } catch {
      // ignore
    }
    return {
      ...DEFAULT_SITE_APPEARANCE,
      seasonal_effect:
        localStorage.getItem('cspu_finals_snowfall_enabled_v1') === '0' ? 'none' : 'snow',
    };
  });
  const [appearanceDbReady, setAppearanceDbReady] = useState<boolean>(false);
  const [appearanceBusy, setAppearanceBusy] = useState<boolean>(false);

  // Sync brand accent attribute onto <html> immediately whenever appearance changes
  useEffect(() => {
    applyBrandAccentToDocument(appearance.brand_accent);
  }, [appearance.brand_accent]);

  // Hydrate & live-sync global appearance, snowfall, snow caps, and announcement banner
  useEffect(() => {
    let active = true;
    void Promise.all([
      quizService.getSnowfallEnabled().catch(() => null),
      quizService.getSiteAppearance().catch(() => null),
    ]).then(([snowRes, appRes]) => {
      if (!active) return;
      if (snowRes) {
        setSnowfallEnabled(snowRes.enabled);
      }
      if (appRes) {
        setAppearanceDbReady(appRes.dbReady);
        if (appRes.hasStoredRow) {
          setAppearance(appRes.config);
          setSnowfallEnabled(appRes.config.seasonal_effect === 'snow');
        } else if (snowRes) {
          setAppearance((prev) => ({
            ...prev,
            seasonal_effect: snowRes.enabled ? 'snow' : 'none',
          }));
        }
      }
    });
    void quizService
      .getSnowCapsEnabled()
      .then((res) => {
        if (active) {
          setSnowCapsEnabled(res.enabled);
          setSnowCapsDbReady(res.dbReady);
        }
      })
      .catch(() => {
        // Keep local fallback value
      });
    void quizService
      .getAnnouncementBanner()
      .then((res) => {
        if (active) {
          setAnnouncement(res.config);
          setAnnouncementDbReady(res.dbReady);
        }
      })
      .catch(() => {
        // Keep local fallback
      });
    const unsubSnow = quizService.subscribeSnowfallEnabled((next) => {
      if (active) {
        setSnowfallEnabled(next);
        setAppearance((prev) => {
          if (next) return { ...prev, seasonal_effect: 'snow' };
          return prev.seasonal_effect === 'snow' ? { ...prev, seasonal_effect: 'none' } : prev;
        });
      }
    });
    const unsubSnowCaps = quizService.subscribeSnowCapsEnabled((next) => {
      if (active) setSnowCapsEnabled(next);
    });
    const unsubBanner = quizService.subscribeAnnouncementBanner((next) => {
      if (active) setAnnouncement(next);
    });
    const unsubAppearance = quizService.subscribeSiteAppearance((next) => {
      if (active) {
        setAppearance(next);
        setSnowfallEnabled(next.seasonal_effect === 'snow');
      }
    });
    return () => {
      active = false;
      unsubSnow();
      unsubSnowCaps();
      unsubBanner();
      unsubAppearance();
    };
  }, []);

  const handleToggleSnowfall = async (next: boolean) => {
    setSnowfallEnabled(next);
    setSnowfallBusy(true);
    const nextEffect = next ? 'snow' : 'none';
    setAppearance((prev) => ({ ...prev, seasonal_effect: nextEffect }));
    const { updated_at: _unused, ...restAppearance } = appearance;
    void _unused;
    try {
      const [snowRes, appRes] = await Promise.all([
        quizService.setSnowfallEnabled(next),
        quizService.setSiteAppearance({
          ...restAppearance,
          seasonal_effect: nextEffect,
        }),
      ]);
      setSnowfallEnabled(snowRes.enabled);
      setAppearance(appRes.config);
      setAppearanceDbReady(appRes.dbReady);
    } finally {
      setSnowfallBusy(false);
    }
  };

  const handleSaveAppearance = async (next: Omit<SiteAppearanceConfig, 'updated_at'>) => {
    setAppearanceBusy(true);
    setAppearance((prev) => ({ ...prev, ...next }));
    setSnowfallEnabled(next.seasonal_effect === 'snow');
    try {
      const res = await quizService.setSiteAppearance(next);
      setAppearance(res.config);
      setAppearanceDbReady(res.dbReady);
      if (next.seasonal_effect === 'snow' || next.seasonal_effect === 'none') {
        await quizService.setSnowfallEnabled(next.seasonal_effect === 'snow').catch(() => undefined);
      }
    } finally {
      setAppearanceBusy(false);
    }
  };

  const handleToggleSnowCaps = async (next: boolean) => {
    setSnowCapsEnabled(next);
    setSnowCapsBusy(true);
    try {
      const res = await quizService.setSnowCapsEnabled(next);
      setSnowCapsEnabled(res.enabled);
      setSnowCapsDbReady(res.dbReady);
    } finally {
      setSnowCapsBusy(false);
    }
  };

  const handleSaveAnnouncement = async (
    next: Omit<AnnouncementBannerConfig, 'updated_at'>
  ) => {
    setAnnouncementBusy(true);
    try {
      const res = await quizService.setAnnouncementBanner(next);
      setAnnouncement(res.config);
      setAnnouncementDbReady(res.dbReady);
    } finally {
      setAnnouncementBusy(false);
    }
  };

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
      setVerifySerial(readVerifySerialFromLocation());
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
    void quizService
      .getAdminUser()
      .then((user) => {
        if (mounted) {
          setAdminUser(user);
          setAuthChecked(true);
        }
      })
      .catch(() => {
        if (mounted) {
          setAdminUser(null);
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
    setPracticeTestActive(false);
    setLiveGameJoined(false);
    if (target !== 'practice') {
      setSelectedPracticeQuizId(null);
    }
    if (target !== 'student') {
      setActiveStudentSession(null);
    }
    setPendingOtpOpen(false);
    setOtpModalOpen(false);
    if (target === 'student') {
      setOtpCloseRequest((n) => n + 1);
    }
    setRoute(target);
    const nextPath =
      target === 'admin'
        ? ADMIN_PORTAL_PATH
        : target === 'practice'
          ? '/practice'
          : target === 'live'
            ? '/live'
            : target === 'profile'
              ? '/profile'
              : target === 'contact'
                ? '/contact'
                : target === 'verify'
                  ? '/verify'
                  : target === 'privacy'
                    ? '/privacy'
                    : target === 'terms'
                      ? '/terms'
                      : target === 'backup'
                        ? '/backup'
                        : target === 'approve_login'
                          ? '/approve-login'
                          : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  };

  const isFullyAuthenticatedAdmin = Boolean(
    adminUser && !adminUser.mfaRequired && !adminUser.discordApprovalRequired
  );

  // Dedicated full-screen projector display route (/live/display/:pin)
  if (displayPin) {
    return (
      <LiveDisplayPage
        pin={displayPin}
        onExit={() => navigate(isFullyAuthenticatedAdmin ? 'admin' : 'live')}
      />
    );
  }

  const handleOpenOtpFromHeader = () => {
    setDisplayPin(null);
    setLiveFullScreen(false);
    setPracticeTestActive(false);
    setLiveGameJoined(false);
    setSelectedPracticeQuizId(null);
    setRoute('student');
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    if (!activeStudentSession) {
      setPendingOtpOpen(true);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const consumePendingOtpOpen = useCallback(() => {
    setPendingOtpOpen(false);
  }, []);

  const handleOpenPracticeQuiz = (quizId?: string) => {
    setSelectedPracticeQuizId(quizId ?? null);
    setRoute('practice');
    if (window.location.pathname !== '/practice') {
      window.history.pushState({}, '', '/practice');
    }
    window.scrollTo(0, 0);
  };

  const handleOpenVerifySerial = (serial: string) => {
    const clean = serial.trim();
    setVerifySerial(clean || null);
    setRoute('verify');
    const nextPath = clean ? `/verify/${encodeURIComponent(clean)}` : '/verify';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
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

  const hideChrome = (route === 'live' && liveFullScreen) || route === 'backup';
  const suppressSnowfall =
    route === 'backup' ||
    (route === 'student' && Boolean(activeStudentSession)) ||
    (route === 'practice' && practiceTestActive) ||
    (route === 'live' && (liveGameJoined || liveFullScreen));
  const showMaintenance =
    appearance.maintenance_enabled && route !== 'admin' && !activeStudentSession;

  const effectiveCapStyle = resolveEffectiveButtonCapStyle(
    appearance.button_cap_style,
    appearance.seasonal_effect
  );
  const effectiveAdminSidebarPx =
    route === 'admin' && isFullyAuthenticatedAdmin && adminUser ? adminSidebarOffsetPx : 0;

  return (
    <SnowCapsProvider
      enabled={snowCapsEnabled && !suppressSnowfall}
      style={effectiveCapStyle}
    >
      <div
        className="min-h-screen bg-[#F6F5F0] text-[#181A1F] admin-shell-with-sidebar"
        style={{ '--admin-sidebar-w': `${effectiveAdminSidebarPx}px` } as React.CSSProperties}
      >
        <SeasonalOverlay
          effect={appearance.seasonal_effect}
          density={appearance.seasonal_density}
          active={!suppressSnowfall}
          subtle={route === 'admin'}
        />
        {!hideChrome && (
          <AppHeader
            route={route}
            onNavigate={navigate}
            onOpenOtpJoin={handleOpenOtpFromHeader}
            otpActive={route === 'student' && (otpModalOpen || Boolean(activeStudentSession))}
            adminUser={isFullyAuthenticatedAdmin ? adminUser : null}
            onAdminSignOut={() => void handleAdminSignOut()}
            subtitleOverride={appearance.department_subtitle}
            hideOpenTests={appearance.hide_open_tests && route !== 'admin'}
            hideLiveArena={appearance.hide_live_arena && route !== 'admin'}
            compactDesktop={effectiveAdminSidebarPx >= 200}
          />
        )}

        {!hideChrome && !showMaintenance && (
          <ExamCountdownBar config={appearance} suppressed={suppressSnowfall} />
        )}

        {!hideChrome && !showMaintenance && (
          <AnnouncementBanner
            config={announcement}
            suppressed={suppressSnowfall}
            onInternalNavigate={(path) => {
              if (path.startsWith('/practice')) navigate('practice');
              else if (path.startsWith('/live')) navigate('live');
              else if (path.startsWith('/profile')) navigate('profile');
              else if (path.startsWith('/contact')) navigate('contact');
              else if (path.startsWith('/privacy')) navigate('privacy');
              else if (path.startsWith('/terms')) navigate('terms');
              else if (path.startsWith('/backup')) navigate('backup');
              else navigate('student');
            }}
          />
        )}

        {!hideChrome && !showMaintenance && route !== 'admin' && (
          <ImportantNoticeModal
            config={appearance}
            suppressed={suppressSnowfall}
            onInternalNavigate={(path) => {
              if (path.startsWith('/practice')) navigate('practice');
              else if (path.startsWith('/live')) navigate('live');
              else if (path.startsWith('/profile')) navigate('profile');
              else if (path.startsWith('/contact')) navigate('contact');
              else if (path.startsWith('/privacy')) navigate('privacy');
              else if (path.startsWith('/terms')) navigate('terms');
              else if (path.startsWith('/backup')) navigate('backup');
              else navigate('student');
            }}
          />
        )}

        {showMaintenance ? (
          <MaintenanceScreen config={appearance} />
        ) : route === 'student' ? (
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
              onOpenProfile={() => navigate('profile')}
              onOpenContact={() => navigate('contact')}
              onOpenPrivacy={() => navigate('privacy')}
              onOpenTerms={() => navigate('terms')}
              homeBadgeOverride={appearance.home_badge_override}
              homeHeroTitleOverride={appearance.home_hero_title_override}
              homeHeroLeadOverride={appearance.home_hero_lead_override}
              homePosterUrl={appearance.home_poster_url}
              footerNoteOverride={appearance.footer_note_override}
              hideOpenTests={appearance.hide_open_tests}
              hideLiveArena={appearance.hide_live_arena}
              footerLinks={appearance.footer_links}
              pendingOtpOpen={pendingOtpOpen}
              onConsumePendingOtpOpen={consumePendingOtpOpen}
              otpCloseRequest={otpCloseRequest}
              onOtpModalChange={setOtpModalOpen}
            />
          )
        ) : route === 'practice' ? (
          <PracticePage
            initialQuizId={selectedPracticeQuizId}
            onClearInitialQuiz={() => setSelectedPracticeQuizId(null)}
            onActiveDockChange={setHasBottomDock}
            onTestActiveChange={setPracticeTestActive}
          />
        ) : route === 'live' ? (
          <LivePlayPage
            onFullScreenModeChange={setLiveFullScreen}
            onGameJoinedChange={setLiveGameJoined}
          />
        ) : route === 'profile' ? (
          <StudentProfilePage
            onOpenOtpJoin={handleOpenOtpFromHeader}
            onOpenPractice={(quizId) => handleOpenPracticeQuiz(quizId)}
            onOpenLiveArena={() => navigate('live')}
            onOpenVerifySerial={handleOpenVerifySerial}
          />
        ) : route === 'contact' ? (
          <ContactPage />
        ) : route === 'verify' ? (
          <VerifyCertificatePage
            initialSerial={verifySerial}
            onBackHome={() => navigate('student')}
          />
        ) : route === 'privacy' || route === 'terms' ? (
          <LegalPage
            doc={route === 'terms' ? 'terms' : 'privacy'}
            onSwitchDoc={(next) => navigate(next)}
            onOpenContact={() => navigate('contact')}
            onBackHome={() => navigate('student')}
          />
        ) : route === 'backup' ? (
          <BackupHomePage
            onJoined={(res) => {
              handleJoined(res);
              setRoute('student');
              if (window.location.pathname !== '/') {
                window.history.pushState({}, '', '/');
              }
            }}
            onOpenPracticeQuiz={handleOpenPracticeQuiz}
            onOpenAllPractice={() => navigate('practice')}
            onOpenLiveArena={handleOpenLiveArena}
            onOpenProfile={() => navigate('profile')}
            onOpenVerify={() => navigate('verify')}
            onOpenContact={() => navigate('contact')}
            onOpenPrivacy={() => navigate('privacy')}
            onOpenTerms={() => navigate('terms')}
            onOpenMainHome={() => navigate('student')}
          />
        ) : route === 'approve_login' ? (
          <ApproveLoginPage onBackHome={() => navigate('student')} />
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
            onSidebarOffsetChange={setAdminSidebarOffsetPx}
            snowfallEnabled={snowfallEnabled}
            snowfallBusy={snowfallBusy}
            onToggleSnowfall={(next) => void handleToggleSnowfall(next)}
            snowCapsEnabled={snowCapsEnabled}
            snowCapsDbReady={snowCapsDbReady}
            snowCapsBusy={snowCapsBusy}
            onToggleSnowCaps={(next) => void handleToggleSnowCaps(next)}
            announcement={announcement}
            announcementDbReady={announcementDbReady}
            announcementBusy={announcementBusy}
            onSaveAnnouncement={(next) => handleSaveAnnouncement(next)}
            appearance={appearance}
            appearanceDbReady={appearanceDbReady}
            appearanceBusy={appearanceBusy}
            onSaveAppearance={(next) => handleSaveAppearance(next)}
          />
        ) : (
          <AdminLoginPage
            pendingUser={
              adminUser && (adminUser.mfaRequired || adminUser.discordApprovalRequired)
                ? adminUser
                : null
            }
            idleLogoutNotice={idleLogoutNotice}
            onSignedIn={(user) => {
              setIdleLogoutNotice(false);
              setAdminUser(user);
            }}
            onCancelPending={() => void handleAdminSignOut()}
          />
        )}

        {!hideChrome && <ScrollToTopButton hasBottomDock={hasBottomDock} />}
      </div>
    </SnowCapsProvider>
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
