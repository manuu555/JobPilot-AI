import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, ExternalLink, LogOut, Mail, Menu, X, Moon, Sun, Search, Zap } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { CommandPalette } from '@/components/CommandPalette';
import {
  OverviewIcon,
  JobsIcon,
  SavedIcon,
  AppliedIcon,
  AutoApplyIcon,
  ResumeIcon,
  CoverLetterIcon,
  InterviewsIcon,
  ProfileIcon,
  ExtensionIcon,
  AdminIcon,
} from '@/components/NavIcons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { api } from '@/lib/api';
import { dispatchDesktopNotifications, type SmartNotificationItem } from '@/lib/desktopNotifications';
import { cn } from '@/lib/utils';

const candidateNav = [
  { to: '/dashboard', label: 'Overview', Icon: OverviewIcon },
  { to: '/jobs', label: 'Jobs', Icon: JobsIcon },
  { to: '/saved', label: 'Saved', Icon: SavedIcon },
  { to: '/applications', label: 'Applications', Icon: AppliedIcon },
  { to: '/automation', label: 'Auto-Apply', Icon: AutoApplyIcon },
  { to: '/resume', label: 'Resume', Icon: ResumeIcon },
  { to: '/assistant', label: 'Cover Letters', Icon: CoverLetterIcon },
  { to: '/interviews', label: 'Interviews', Icon: InterviewsIcon },
  { to: '/profile', label: 'Profile', Icon: ProfileIcon },
  { to: '/extension', label: 'Browser Extension', Icon: ExtensionIcon },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  const { data: autopilotTelemetry } = useQuery({
    queryKey: ['topbar-autopilot-status'],
    queryFn: () =>
      api.get<{
        enabled?: boolean;
        successfulToday?: number;
        dailyApplicationLimit?: number;
        remainingToday?: number;
      }>('/autopilot/status'),
    refetchInterval: 20000,
    enabled: Boolean(user),
  });

  const { data: browserTelemetry } = useQuery({
    queryKey: ['topbar-browser-status'],
    queryFn: () =>
      api.get<{
        session: {
          running: boolean;
          currentIndex: number;
          totalJobs: number;
          currentStep: string;
          items?: Array<{ status: string; company?: string }>;
        } | null;
      }>('/applications/browser-apply/status'),
    refetchInterval: 3500,
    enabled: Boolean(user),
  });

  const otpWaitingItem = browserTelemetry?.session?.running
    ? browserTelemetry.session.items?.find((it) => it.status === 'paused_otp')
    : undefined;

  const { data: notifData } = useQuery({
    queryKey: ['notifications-badge'],
    queryFn: () => api.get<{ unreadCount: number; notifications: SmartNotificationItem[] }>('/notifications'),
    refetchInterval: 20000,
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (notifData?.notifications?.length) {
      dispatchDesktopNotifications(notifData.notifications);
    }
  }, [notifData]);

  const unread = notifData?.unreadCount || 0;

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navItems =
    user?.role === 'admin'
      ? [...candidateNav, { to: '/admin', label: 'Admin Console', Icon: AdminIcon }]
      : candidateNav;

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border/70 px-4">
        <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center">
          <Logo size="sm" />
        </Link>
        <button
          className="rounded-full p-1.5 text-muted-foreground hover:bg-foreground/10 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const NavIcon = item.Icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-2xl px-2.5 py-2 text-[13.5px] font-medium transition-all',
                  isActive
                    ? 'border border-[#4B82FF]/45 bg-[#4B82FF]/12 text-[#111522] font-semibold shadow-sm dark:border-[#669BFF]/45 dark:bg-[#4B82FF]/18 dark:text-[#FFFFFF]'
                    : 'border border-transparent text-muted-foreground hover:bg-[#536684]/10 dark:hover:bg-[#303D59]/45 hover:text-foreground'
                )
              }
            >
              <NavIcon className="h-7 w-7 shrink-0 transition-transform group-hover:scale-105" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-border/70 p-3.5">
        <div className="glass-pill mb-2.5 flex items-center gap-2.5 rounded-2xl p-2.5">
          <ProfileIcon className="h-8 w-8 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">{user?.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-xs text-muted-foreground hover:text-destructive"
          onClick={handleLogout}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen overflow-x-clip">
      <div className="ambient-grid pointer-events-none absolute inset-0 -z-10 opacity-45" />

      <aside className="hidden w-64 shrink-0 lg:fixed lg:inset-y-3 lg:left-3 lg:flex lg:flex-col">
        <div className="glass-panel flex h-full flex-col overflow-hidden rounded-[26px]">
          {SidebarContent}
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="glass-surface relative z-10 flex w-64 flex-col shadow-2xl">
            {SidebarContent}
          </aside>
        </div>
      )}

      <div className="flex flex-1 flex-col lg:pl-[17.5rem]">
        <header className="glass-surface sticky top-3 z-30 mx-4 mt-3 flex h-14 items-center justify-between gap-3 rounded-full border px-4 sm:mx-6 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="rounded-full p-2 text-muted-foreground hover:bg-foreground/10 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
<<<<<<< Updated upstream
            <div className="hidden items-center gap-2 sm:flex">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                Career workspace
              </span>
=======
            <div className="hidden items-center gap-2 sm:flex min-w-0">
              {browserTelemetry?.session?.running ? (
                <div className="flex items-center gap-2">
                  <Link
                    to="/automation"
                    className="glass-pill inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition hover:bg-emerald-500/20"
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    Chrome Live {browserTelemetry.session.currentIndex}/{browserTelemetry.session.totalJobs}
                  </Link>
                  {otpWaitingItem && (
                    <a
                      href="https://mail.google.com"
                      target="_blank"
                      rel="noreferrer"
                      className="glass-pill inline-flex items-center gap-1.5 rounded-full border border-amber-500/45 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 transition hover:bg-amber-500/25"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      OTP Needed{otpWaitingItem.company ? ` (${otpWaitingItem.company})` : ''} · Open Gmail
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ) : (
                <Link
                  to="/automation"
                  className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground transition"
                >
                  <span className="h-2 w-2 rounded-full bg-[#3366E2] dark:bg-[#669BFF]" />
                  <span>India Verified Boards</span>
                  {autopilotTelemetry && (
                    <span className="glass-pill rounded-full px-2 py-0.5 text-[11px] font-semibold text-foreground">
                      <Zap className="mr-1 inline h-3 w-3 text-primary" />
                      {autopilotTelemetry.successfulToday ?? 0}/{autopilotTelemetry.dailyApplicationLimit ?? 20} Sent IST
                    </span>
                  )}
                </Link>
              )}
>>>>>>> Stashed changes
              {user?.role === 'admin' && <Badge variant="default">Admin</Badge>}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="glass-pill hidden md:inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 text-xs text-muted-foreground transition hover:text-foreground"
              aria-label="Open command palette"
            >
              <Search className="h-3.5 w-3.5 text-primary" />
              <span>Quick Search & Actions</span>
              <kbd className="rounded border border-border/70 bg-background/50 px-1.5 py-0.5 font-mono text-[10px]">
                ⌘K
              </kbd>
            </button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCmdOpen(true)}
              className="md:hidden"
              aria-label="Open quick command palette"
            >
              <Search className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              title="Toggle light/dark theme"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" size="icon" className="relative" asChild>
              <Link to="/notifications" aria-label="Notifications">
                <Bell className="h-4 w-4" />
                {unread > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground shadow">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild className="hidden sm:inline-flex">
              <Link to="/jobs">Browse Jobs</Link>
            </Button>
          </div>
        </header>
        <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8 lg:pb-8">
          {children}
        </main>

        {/* Responsive Apple Glass Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile quick navigation"
          className="glass-surface fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-full border px-2 py-1.5 lg:hidden"
        >
          {[
            { to: '/dashboard', label: 'Overview', Icon: OverviewIcon },
            { to: '/jobs', label: 'Jobs', Icon: JobsIcon },
            { to: '/automation', label: 'Auto-Apply', Icon: AutoApplyIcon },
            { to: '/applications', label: 'Applied', Icon: AppliedIcon },
            { to: '/profile', label: 'Profile', Icon: ProfileIcon },
          ].map((item) => {
            const NavIcon = item.Icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex min-w-[56px] flex-col items-center gap-0.5 rounded-full px-2 py-1 text-[10px] font-medium transition-all',
                    isActive
                      ? 'bg-primary/15 text-primary dark:bg-white/15 dark:text-teal-200'
                      : 'text-muted-foreground'
                  )
                }
              >
                <NavIcon className="h-6 w-6" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
