import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, LogOut, Menu, X, Moon, Sun } from 'lucide-react';
import { Logo } from '@/components/Logo';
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
                    ? 'glass-pill text-foreground font-semibold border-primary/40 dark:border-white/30'
                    : 'text-muted-foreground hover:bg-foreground/5 dark:hover:bg-white/10 hover:text-foreground'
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
      <div className="ambient-grid pointer-events-none fixed inset-0 -z-10 opacity-65" />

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
        <header className="glass-surface sticky top-3 z-30 mx-4 mt-3 flex h-14 items-center justify-between rounded-full border px-4 sm:mx-6 sm:px-5">
          <div className="flex items-center gap-3">
            <button
              className="rounded-full p-2 text-muted-foreground hover:bg-foreground/10 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                India Verified Boards Live
              </span>
              {user?.role === 'admin' && <Badge variant="default">Admin</Badge>}
            </div>
          </div>

          <div className="flex items-center gap-2">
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
