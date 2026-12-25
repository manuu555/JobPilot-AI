import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bell, BellRing, CheckCheck, ExternalLink, Play, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/feedback';
import {
  getDesktopNotificationPermission,
  requestDesktopNotificationPermission,
  type DesktopPermissionState,
} from '@/lib/desktopNotifications';
import { formatLabel, formatRelativeDate } from '@/lib/utils';

export default function NotificationsPage() {
  const qc = useQueryClient();
  const [perm, setPerm] = useState<DesktopPermissionState>(getDesktopNotificationPermission());

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<{ notifications: any[]; unreadCount: number }>('/notifications'),
    refetchInterval: 20000,
  });

  const markRead = async (id: string) => {
    await api.patch(`/notifications/${id}/read`);
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['notifications-badge'] });
  };

  const markAll = async () => {
    await api.post('/notifications/read-all');
    toast.success('All notifications marked read');
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['notifications-badge'] });
  };

  const enableDesktopAlerts = async () => {
    const next = await requestDesktopNotificationPermission();
    setPerm(next);
    if (next === 'granted') {
      toast.success('Windows desktop notifications enabled for OTP, CAPTCHA, matches & submissions!');
    } else if (next === 'denied') {
      toast.warning('Desktop alerts blocked in browser settings. Enable Notifications for localhost.');
    }
  };

  const continueApplication = async (applicationId: string) => {
    try {
      await api.post(`/applications/${applicationId}/resume`, {});
      toast.success('Application resumed — ready to continue!');
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['applications'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const getBadgeVariant = (type: string) => {
    if (type === 'otp_required' || type === 'captcha_required' || type === 'session_expired') return 'danger';
    if (type === 'manual_review' || type === 'resume_failed') return 'warning';
    return 'default';
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            OTP/CAPTCHA verification alerts, manual review prompts, match discoveries & submission confirmations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {perm !== 'unsupported' && (
            <Button
              variant={perm === 'granted' ? 'outline' : 'default'}
              size="sm"
              onClick={enableDesktopAlerts}
              disabled={perm === 'granted'}
            >
              <BellRing className="h-4 w-4" />
              {perm === 'granted' ? 'Desktop Alerts ON' : 'Enable Windows Alerts'}
            </Button>
          )}
          {(data?.unreadCount || 0) > 0 && (
            <Button variant="outline" size="sm" onClick={markAll}>
              <CheckCheck className="h-4 w-4" /> Mark all read
            </Button>
          )}
        </div>
      </div>

      {!data?.notifications?.length ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="No notifications yet"
          description="You will see new matches, OTP/CAPTCHA requests, manual review prompts, and confirmation updates here."
        />
      ) : (
        <div className="space-y-3">
          {data.notifications.map((n) => (
            <Card key={n._id} className={n.read ? 'opacity-75' : 'border-primary/40'}>
              <CardContent className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-start">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{n.title}</p>
                    {!n.read && <Badge variant={getBadgeVariant(n.type)}>{formatLabel(n.type)}</Badge>}
                    {n.applicationStatus && <Badge variant="outline">{formatLabel(n.applicationStatus)}</Badge>}
                  </div>
                  {(n.company || n.jobTitle) && (
                    <p className="text-xs font-medium text-foreground/85">
                      {n.company}{n.company && n.jobTitle ? ' · ' : ''}{n.jobTitle}
                    </p>
                  )}
                  <p className="text-sm text-muted-foreground">{n.message}</p>
                  {n.requiredAction && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" /> Action: {n.requiredAction}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Detected {formatRelativeDate(n.detectedAt || n.createdAt)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {n.applicationUrl && (
                      <Button size="sm" asChild>
                        <a href={n.applicationUrl} target="_blank" rel="noreferrer">
                          Open Application <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                    {n.applicationId &&
                      ['otp_required', 'captcha_required', 'manual_review', 'session_expired'].includes(n.type) && (
                        <Button size="sm" variant="outline" onClick={() => continueApplication(n.applicationId)}>
                          <Play className="h-3.5 w-3.5" /> Continue Application
                        </Button>
                      )}
                    {n.link && (
                      <Link to={n.link} className="text-xs font-medium text-primary hover:underline px-1">
                        View in Tracker →
                      </Link>
                    )}
                  </div>
                </div>
                {!n.read && (
                  <Button variant="ghost" size="sm" onClick={() => markRead(n._id)} className="shrink-0">
                    Mark read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
