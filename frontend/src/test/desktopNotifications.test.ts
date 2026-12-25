import { describe, it, expect, beforeEach, vi } from 'vitest';
import { dispatchDesktopNotifications } from '../lib/desktopNotifications';

describe('Windows Desktop Notification Helper', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('dispatches deduplicated desktop alerts only once per unread priority notification', () => {
    const created: Array<{ title: string; body: string }> = [];
    const MockNotification = vi.fn().mockImplementation(function (this: any, title: string, opts: any) {
      created.push({ title, body: opts?.body || '' });
      this.close = vi.fn();
    });
    (MockNotification as any).permission = 'granted';
    (globalThis as any).Notification = MockNotification;

    const items = [
      {
        _id: 'n-otp-1',
        type: 'otp_required',
        title: 'OTP Required: TechCorp',
        message: 'Enter OTP directly on employer page.',
        requiredAction: 'Complete OTP verification',
        read: false,
      },
      {
        _id: 'n-read-1',
        type: 'captcha_required',
        title: 'Already read',
        message: 'Skip this.',
        read: true,
      },
    ];

    const first = dispatchDesktopNotifications(items);
    const second = dispatchDesktopNotifications(items);

    expect(first).toBe(1);
    expect(second).toBe(0); // deduplicated!
    expect(created[0].title).toBe('OTP Required: TechCorp');
    expect(created[0].body).toContain('Complete OTP verification');
  });
});
