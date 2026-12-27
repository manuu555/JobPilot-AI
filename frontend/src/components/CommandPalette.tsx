import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight,
  Bell,
  Bookmark,
  Briefcase,
  Chrome,
  Compass,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Mail,
  Moon,
  Play,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Target,
  User,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  group: 'Quick Actions' | 'Navigation' | 'Account & System';
  keywords: string;
  Icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void | Promise<void>;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const close = () => {
    onOpenChange(false);
    setQuery('');
    setActiveIdx(0);
  };

  const items: CommandItem[] = useMemo(() => {
    const go = (path: string) => () => {
      close();
      navigate(path);
    };

    const base: CommandItem[] = [
      {
        id: 'act-chrome',
        title: 'Launch Chrome Auto-Apply Queue',
        subtitle: 'Open real Chrome & fill pending eligible applications one by one',
        group: 'Quick Actions',
        keywords: 'chrome auto apply browser start queue submit',
        Icon: Play,
        onSelect: async () => {
          close();
          try {
            await api.post('/applications/browser-apply', { autoSubmit: true });
            toast.success('Live Chrome Auto-Apply queue launched!');
            navigate('/automation');
          } catch (err: any) {
            toast.error(err.message || 'Could not start Chrome Auto-Apply');
          }
        },
      },
      {
        id: 'act-cycle',
        title: 'Discover Jobs & Run Smart Match',
        subtitle: 'Sync verified Indian fresher boards & score eligibility against resume',
        group: 'Quick Actions',
        keywords: 'sync discover fetch live jobs refresh autopilot',
        Icon: RefreshCw,
        onSelect: async () => {
          close();
          try {
            toast.message('Running live job discovery + AI matching...');
            await api.post('/autopilot/run-cycle', {});
            toast.success('Discovery & AI match cycle complete.');
            navigate('/jobs');
          } catch (err: any) {
            toast.error(err.message || 'Discovery cycle failed');
          }
        },
      },
      {
        id: 'act-theme',
        title: theme === 'dark' ? 'Switch to Light Liquid Glass' : 'Switch to Dark Liquid Glass',
        subtitle: 'Toggle optical dual-theme glass aesthetic across all views',
        group: 'Quick Actions',
        keywords: 'theme dark light mode glass appearance',
        Icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => {
          toggleTheme();
          close();
        },
      },
      {
        id: 'nav-overview',
        title: 'Career Overview',
        subtitle: 'Mission control KPIs, quota progress & top AI matches',
        group: 'Navigation',
        keywords: 'home dashboard overview kpis',
        Icon: LayoutDashboard,
        onSelect: go('/'),
      },
      {
        id: 'nav-jobs',
        title: 'Discover Verified Jobs',
        subtitle: 'Greenhouse, Lever, Ashby & fresher roles across India',
        group: 'Navigation',
        keywords: 'jobs search filter browse fresher',
        Icon: Compass,
        onSelect: go('/jobs'),
      },
      {
        id: 'nav-automation',
        title: 'Smart Auto-Apply Engine',
        subtitle: 'Live Chrome queue logs, IST 20/day quota & human verification',
        group: 'Navigation',
        keywords: 'auto apply automation queue bot quota',
        Icon: Zap,
        onSelect: go('/automation'),
      },
      {
        id: 'nav-apps',
        title: 'Applications Tracker',
        subtitle: 'Verified WEB receipts, OTP/CAPTCHA pauses & funnel analytics',
        group: 'Navigation',
        keywords: 'applications applied tracker receipts history',
        Icon: Briefcase,
        onSelect: go('/applications'),
      },
      {
        id: 'nav-saved',
        title: 'Saved Jobs',
        subtitle: 'Shortlisted opportunities ready for review or Chrome auto-apply',
        group: 'Navigation',
        keywords: 'saved bookmark list',
        Icon: Bookmark,
        onSelect: go('/saved'),
      },
      {
        id: 'nav-resume',
        title: 'Resume Intelligence',
        subtitle: 'Upload PDF/DOCX, AI parsing & pre-generated Gemini Q&As',
        group: 'Navigation',
        keywords: 'resume cv pdf docx parse qa',
        Icon: FileText,
        onSelect: go('/resume'),
      },
      {
        id: 'nav-cover',
        title: 'Cover Letters & Outreach',
        subtitle: 'Generate role-tailored cover letters grounded in your resume',
        group: 'Navigation',
        keywords: 'cover letter outreach mail',
        Icon: Mail,
        onSelect: go('/cover-letters'),
      },
      {
        id: 'nav-interviews',
        title: 'Interview Preparation',
        subtitle: 'JD-specific technical, coding & HR practice questions',
        group: 'Navigation',
        keywords: 'interview prep coding hr questions',
        Icon: GraduationCap,
        onSelect: go('/interviews'),
      },
      {
        id: 'nav-profile',
        title: 'My Profile & Declarations',
        subtitle: 'Address, education, skills, EEO & pre-authorized consent settings',
        group: 'Account & System',
        keywords: 'profile address eeo settings consent education',
        Icon: User,
        onSelect: go('/profile'),
      },
      {
        id: 'nav-prefs',
        title: 'Target Roles & Matching Rules',
        subtitle: 'Configure target cities, work modes, batch & match threshold',
        group: 'Account & System',
        keywords: 'preferences target roles skills cities salary',
        Icon: Target,
        onSelect: go('/target-jobs'),
      },
      {
        id: 'nav-ext',
        title: 'Chrome Extension (MV3)',
        subtitle: 'Connect Manifest V3 browser autofill token & sidekick',
        group: 'Account & System',
        keywords: 'extension chrome manifest autofill token',
        Icon: Chrome,
        onSelect: go('/extension'),
      },
      {
        id: 'nav-notif',
        title: 'Notifications Center',
        subtitle: 'OTP alerts, CAPTCHA pauses & application receipts',
        group: 'Account & System',
        keywords: 'notifications alerts otp captcha',
        Icon: Bell,
        onSelect: go('/notifications'),
      },
    ];

    if (user?.role === 'admin') {
      base.push({
        id: 'nav-admin',
        title: 'Admin Telemetry Console',
        subtitle: 'Source connectors, ingestion health & platform logs',
        group: 'Account & System',
        keywords: 'admin connectors sources logs health',
        Icon: Shield,
        onSelect: go('/admin'),
      });
    } else {
      base.push({
        id: 'nav-settings',
        title: 'SMTP & Gemini Integrations',
        subtitle: 'Configure live AI provider & notification email delivery',
        group: 'Account & System',
        keywords: 'settings smtp gemini api key email',
        Icon: Settings,
        onSelect: go('/automation'),
      });
    }

    return base;
  }, [navigate, theme, toggleTheme, user?.role]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        filtered[activeIdx].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, activeIdx]);

  if (!open) return null;

  const grouped = (['Quick Actions', 'Navigation', 'Account & System'] as const)
    .map((group) => ({
      group,
      rows: filtered.filter((item) => item.group === group),
    }))
    .filter((g) => g.rows.length > 0);

  let flatIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-20 backdrop-blur-md"
      onClick={close}
    >
      <div
        className="glass-panel w-full max-w-xl overflow-hidden rounded-[26px] border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-border/60 px-4 py-3.5">
          <Search className="h-4 w-4 text-primary shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to workspace, launch Chrome Auto-Apply, or run action..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="rounded-md border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2.5 space-y-3">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              <Sparkles className="mx-auto mb-2 h-5 w-5 opacity-60" />
              No matching command or page for "{query}".
            </div>
          ) : (
            grouped.map(({ group, rows }) => (
              <div key={group}>
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group}
                </p>
                <div className="space-y-0.5">
                  {rows.map((item) => {
                    flatIndex += 1;
                    const idx = flatIndex;
                    const active = idx === activeIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => item.onSelect()}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-all',
                          active
                            ? 'bg-primary/15 text-foreground ring-1 ring-primary/30'
                            : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground'
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                              active
                                ? 'border-primary/40 bg-primary/20 text-primary'
                                : 'border-border/60 bg-background/40 text-muted-foreground'
                            )}
                          >
                            <item.Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {item.title}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                        <ArrowRight
                          className={cn(
                            'h-3.5 w-3.5 shrink-0 transition-opacity',
                            active ? 'opacity-90 text-primary' : 'opacity-0'
                          )}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-4 py-2 text-[10px] text-muted-foreground">
          <span>Use ↑ ↓ to navigate · ↵ to run</span>
          <span>JobPilot AI Command Center</span>
        </div>
      </div>
    </div>
  );
}
