import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { AppLayout } from '@/components/AppLayout';
import { Ambient3DCanvas } from '@/components/Ambient3DCanvas';

import LandingPage from '@/pages/LandingPage';
import LoginPage from '@/pages/LoginPage';
import RegisterPage from '@/pages/RegisterPage';
import ForgotPasswordPage from '@/pages/ForgotPasswordPage';
import DashboardPage from '@/pages/DashboardPage';
import OnboardingPage from '@/pages/OnboardingPage';
import JobsPage from '@/pages/JobsPage';
import JobDetailPage from '@/pages/JobDetailPage';
import SavedJobsPage from '@/pages/SavedJobsPage';
import ApplicationsPage from '@/pages/ApplicationsPage';
import ResumePage from '@/pages/ResumePage';
import ProfilePage from '@/pages/ProfilePage';
import AssistantPage from '@/pages/AssistantPage';
import InterviewsPage from '@/pages/InterviewsPage';
import AutomationPage from '@/pages/AutomationPage';
import NotificationsPage from '@/pages/NotificationsPage';
import ExtensionPage from '@/pages/ExtensionPage';
import AdminPage from '@/pages/AdminPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 25_000,
      retry: 1,
    },
  },
});

function ProtectedRoute({
  children,
  adminOnly = false,
}: {
  children: React.ReactNode;
  adminOnly?: boolean;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Loading JobPilot AI...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" state={{ returnTo: location.pathname + location.search }} replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return <AppLayout>{children}</AppLayout>;
}

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      toastOptions={{
        className:
          'glass-surface !rounded-2xl !border !border-white/75 dark:!border-white/20 !text-foreground !shadow-2xl',
      }}
    />
  );
}

export default function App() {
  React.useEffect(() => {
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let activeTiltCard: HTMLElement | null = null;
    let activeMagBtn: HTMLElement | null = null;
    let rafId: number | null = null;
    let pendingEvent: PointerEvent | null = null;

    const resetTilt = (el: HTMLElement | null) => {
      if (!el) return;
      el.style.removeProperty('--rx');
      el.style.removeProperty('--ry');
      el.style.removeProperty('--ty');
      el.style.removeProperty('--sc');
    };

    const resetMag = (el: HTMLElement | null) => {
      if (!el) return;
      el.style.removeProperty('--bx');
      el.style.removeProperty('--by');
    };

    const flush = () => {
      rafId = null;
      const event = pendingEvent;
      if (!event || !(event.target instanceof Element)) return;

      const btn = event.target.closest<HTMLElement>('.btn-3d, .career-primary');
      if (activeMagBtn && activeMagBtn !== btn) {
        resetMag(activeMagBtn);
        activeMagBtn = null;
      }
      if (btn) {
        const bRect = btn.getBoundingClientRect();
        const dx = ((event.clientX - (bRect.left + bRect.width / 2)) / Math.max(1, bRect.width)) * 7;
        const dy = ((event.clientY - (bRect.top + bRect.height / 2)) / Math.max(1, bRect.height)) * 5;
        btn.style.setProperty('--bx', `${dx.toFixed(1)}px`);
        btn.style.setProperty('--by', `${dy.toFixed(1)}px`);
        activeMagBtn = btn;
      }

      const card = event.target.closest<HTMLElement>('.glass-card-3d, .career-preview, .career-feature');
      if (activeTiltCard && activeTiltCard !== card) {
        resetTilt(activeTiltCard);
        activeTiltCard = null;
      }
      if (!card) return;
      const bounds = card.getBoundingClientRect();
      const relX = event.clientX - bounds.left;
      const relY = event.clientY - bounds.top;
      card.style.setProperty('--light-x', `${relX.toFixed(1)}px`);
      card.style.setProperty('--light-y', `${relY.toFixed(1)}px`);

      if (
        card.classList.contains('glass-card-3d') &&
        bounds.height <= 430 &&
        !card.dataset.noTilt &&
        !card.querySelector('[aria-haspopup="listbox"], input, textarea, select')
      ) {
        const px = Math.max(0, Math.min(1, relX / Math.max(1, bounds.width)));
        const py = Math.max(0, Math.min(1, relY / Math.max(1, bounds.height)));
        const rx = ((0.5 - py) * 10.5).toFixed(2);
        const ry = ((px - 0.5) * 10.5).toFixed(2);
        card.style.setProperty('--rx', `${rx}deg`);
        card.style.setProperty('--ry', `${ry}deg`);
        card.style.setProperty('--ty', '-5px');
        card.style.setProperty('--sc', '1.012');
        activeTiltCard = card;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      pendingEvent = event;
      if (rafId === null) {
        rafId = requestAnimationFrame(flush);
      }
    };

    const onClear = () => {
      resetTilt(activeTiltCard);
      activeTiltCard = null;
      resetMag(activeMagBtn);
      activeMagBtn = null;
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onClear, { passive: true });
    window.addEventListener('scroll', onClear, { passive: true });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onClear);
      window.removeEventListener('scroll', onClear);
    };
  }, []);

  return (
    <ThemeProvider>
      <Ambient3DCanvas />
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
              <Route path="/onboarding" element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
              <Route path="/jobs" element={<ProtectedRoute><JobsPage /></ProtectedRoute>} />
              <Route path="/jobs/:id" element={<ProtectedRoute><JobDetailPage /></ProtectedRoute>} />
              <Route path="/saved" element={<ProtectedRoute><SavedJobsPage /></ProtectedRoute>} />
              <Route path="/applications" element={<ProtectedRoute><ApplicationsPage /></ProtectedRoute>} />
              <Route path="/resume" element={<ProtectedRoute><ResumePage /></ProtectedRoute>} />
              <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
              <Route path="/assistant" element={<ProtectedRoute><AssistantPage /></ProtectedRoute>} />
              <Route path="/interviews" element={<ProtectedRoute><InterviewsPage /></ProtectedRoute>} />
              <Route path="/automation" element={<ProtectedRoute><AutomationPage /></ProtectedRoute>} />
              <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
              <Route path="/extension" element={<ProtectedRoute><ExtensionPage /></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute adminOnly><AdminPage /></ProtectedRoute>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
          <ThemedToaster />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
