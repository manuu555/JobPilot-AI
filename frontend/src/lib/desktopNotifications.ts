const NOTIFIED_KEY = 'jobpilot_desktop_notified_ids';

export type DesktopPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getDesktopNotificationPermission(): DesktopPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestDesktopNotificationPermission(): Promise<DesktopPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

function getAlreadyNotifiedSet(): Set<string> {
  try {
    const raw = sessionStorage.getItem(NOTIFIED_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function saveNotifiedSet(set: Set<string>) {
  try {
    const trimmed = Array.from(set).slice(-120);
    sessionStorage.setItem(NOTIFIED_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export interface SmartNotificationItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  link?: string;
  applicationUrl?: string;
  requiredAction?: string;
}

const PRIORITY_TYPES = new Set([
  'otp_required',
  'captcha_required',
  'manual_review',
  'resume_failed',
  'session_expired',
  'new_match',
  'application_update',
]);

/**
 * Triggers deduplicated Windows/browser desktop alerts via the standard Notification API
 * for important unread JobPilot notifications. Never fires the same alert twice per session.
 */
export function dispatchDesktopNotifications(items: SmartNotificationItem[]): number {
  if (getDesktopNotificationPermission() !== 'granted') return 0;
  const seen = getAlreadyNotifiedSet();
  let sent = 0;

  for (const n of items) {
    if (n.read || seen.has(n._id) || !PRIORITY_TYPES.has(n.type)) continue;
    try {
      const notif = new Notification(n.title, {
        body: n.requiredAction ? `${n.requiredAction}\n${n.message}` : n.message,
        icon: '/favicon.png',
        tag: n._id,
        requireInteraction: n.type === 'otp_required' || n.type === 'captcha_required',
      });
      notif.onclick = () => {
        window.focus();
        if (n.applicationUrl && (n.type === 'otp_required' || n.type === 'captcha_required')) {
          window.open(n.applicationUrl, '_blank', 'noopener,noreferrer');
        } else if (n.link) {
          window.location.href = n.link;
        }
        notif.close();
      };
      seen.add(n._id);
      sent += 1;
    } catch {
      // ignore Notification constructor errors in restricted environments
    }
  }

  if (sent > 0) saveNotifiedSet(seen);
  return sent;
}
