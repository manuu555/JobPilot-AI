// JobPilot AI Background Service Worker (Manifest V3) v2.0
// Fetches verified profile, tailored cover letter, decrypted resume file, and records real confirmations.
// NEVER stores third-party job portal passwords. NEVER bypasses CAPTCHAs.

function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(['apiBaseUrl', 'authToken', 'autoFillOnLoad', 'autoSubmitEnabled'], (cfg) => {
      resolve({
        base: (cfg.apiBaseUrl || 'http://localhost:5000/api').replace(/\/$/, ''),
        token: cfg.authToken || '',
        autoFillOnLoad: cfg.autoFillOnLoad !== false, // default ON
        autoSubmitEnabled: Boolean(cfg.autoSubmitEnabled), // explicit opt-in default OFF
      });
    });
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'GET_SETTINGS') {
    getConfig().then((cfg) => sendResponse({ ok: true, ...cfg }));
    return true;
  }

  if (message?.type === 'SET_AUTO_SUBMIT') {
    chrome.storage.sync.set({ autoSubmitEnabled: Boolean(message.enabled) }, () => {
      sendResponse({ ok: true, autoSubmitEnabled: Boolean(message.enabled) });
    });
    return true;
  }

  if (message?.type === 'GET_QUEUE_STATE') {
    chrome.storage.local.get(['autoApplyQueue'], (res) => {
      sendResponse({ ok: true, queue: res.autoApplyQueue || null });
    });
    return true;
  }

  if (message?.type === 'STOP_QUEUE') {
    chrome.storage.local.remove(['autoApplyQueue'], () => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message?.type === 'START_QUEUE') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ ok: false, error: 'Paste your JobPilot token in Extension Options first.' });
        return;
      }
      try {
        const res = await fetch(`${base}/applications?status=pending_review`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          sendResponse({ ok: false, error: `API returned HTTP ${res.status}. Refresh your token.` });
          return;
        }
        const rawList = data.applications || data.items || [];
        const jobs = rawList
          .filter((a) => a.applyUrl && /^https?:\/\//i.test(a.applyUrl))
          .map((a) => ({
            applicationId: a._id,
            company: a.company,
            title: a.jobTitle,
            applyUrl: a.applyUrl,
            matchScore: a.matchScore || 0,
          }));
        if (!jobs.length) {
          sendResponse({ ok: false, error: 'No pending_review jobs found. Run Search Jobs + Auto-Apply first.' });
          return;
        }
        const queue = {
          active: true,
          jobs,
          index: 0,
          startedAt: new Date().toISOString(),
        };
        await chrome.storage.local.set({ autoApplyQueue: queue });
        chrome.tabs.create({ url: jobs[0].applyUrl });
        sendResponse({ ok: true, queue });
      } catch (err) {
        sendResponse({ ok: false, error: `Cannot reach JobPilot API: ${String(err)}` });
      }
    });
    return true;
  }

  if (message?.type === 'NEXT_IN_QUEUE') {
    chrome.storage.local.get(['autoApplyQueue'], async (res) => {
      const q = res.autoApplyQueue;
      if (!q?.active || !Array.isArray(q.jobs) || q.jobs.length === 0) {
        sendResponse({ ok: false, error: 'Queue is empty.' });
        return;
      }
      const nextIdx = (q.index || 0) + 1;
      if (nextIdx >= q.jobs.length) {
        await chrome.storage.local.remove(['autoApplyQueue']);
        chrome.notifications?.create(`jp-queue-done-${Date.now()}`, {
          type: 'basic',
          iconUrl: 'icon.png',
          title: 'JobPilot AI — Queue Complete',
          message: `Finished opening all ${q.jobs.length} prepared application(s)! Check Applications for confirmations.`,
          priority: 1,
        });
        sendResponse({ ok: true, done: true, queue: null });
        return;
      }
      const updated = { ...q, index: nextIdx };
      await chrome.storage.local.set({ autoApplyQueue: updated });
      chrome.tabs.create({ url: updated.jobs[nextIdx].applyUrl });
      sendResponse({ ok: true, done: false, queue: updated });
    });
    return true;
  }

  if (message?.type === 'FETCH_PROFILE_PAYLOAD') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ ok: false, error: 'Not connected. Open Extension Options and paste your JobPilot session token.' });
        return;
      }
      const urlParam = message.pageUrl ? `?url=${encodeURIComponent(message.pageUrl)}` : '';
      try {
        const res = await fetch(`${base}/extension/profile-payload${urlParam}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          sendResponse({ ok: false, error: `API returned HTTP ${res.status}. Refresh your token in JobPilot → Browser Extension.` });
          return;
        }
        const profile = await res.json();
        sendResponse({ ok: true, profile });
      } catch (err) {
        sendResponse({ ok: false, error: `Cannot reach JobPilot API (${String(err)}). Make sure npm run dev is running.` });
      }
    });
    return true;
  }

  if (message?.type === 'FETCH_RESUME_FILE') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ ok: false, error: 'Missing token' });
        return;
      }
      const params = new URLSearchParams();
      if (message.pageUrl) params.set('url', message.pageUrl);
      if (message.accept) params.set('accept', message.accept);
      if (message.maxSizeBytes) params.set('maxSizeBytes', String(message.maxSizeBytes));
      const qs = params.toString() ? `?${params.toString()}` : '';
      try {
        const res = await fetch(`${base}/extension/resume-file${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          sendResponse({
            ok: false,
            error: data.error || data.message || `No matching approved resume (HTTP ${res.status})`,
          });
          return;
        }
        sendResponse({ ok: true, file: data });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    });
    return true;
  }

  if (message?.type === 'PAUSE_APPLICATION') {
    getConfig().then(async ({ base, token }) => {
      if (message.reason === 'otp_required' || message.reason === 'captcha_detected' || message.reason === 'session_expired') {
        try {
          const title =
            message.reason === 'otp_required'
              ? 'JobPilot AI — OTP Verification Required'
              : message.reason === 'captcha_detected'
              ? 'JobPilot AI — CAPTCHA Required'
              : 'JobPilot AI — Session Expired';
          chrome.notifications?.create(`jp-${message.reason}-${Date.now()}`, {
            type: 'basic',
            iconUrl: 'icon.png',
            title,
            message: message.detail || `Complete verification directly on ${message.host || 'the employer page'}.`,
            priority: 2,
          });
        } catch {
          // non-blocking
        }
      }
      if (!token) {
        sendResponse({ ok: false });
        return;
      }
      try {
        const res = await fetch(`${base}/extension/pause-application`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            pageUrl: message.pageUrl || '',
            host: message.host || 'unknown',
            reason: message.reason || 'unknown_question',
            detail: message.detail || '',
            resumeId: message.resumeId || undefined,
            savedFormState: message.savedFormState || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        sendResponse({ ok: res.ok, ...data });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    });
    return true;
  }

  if (message?.type === 'MAP_FORM') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ ok: false, error: 'Missing token' });
        return;
      }
      try {
        const res = await fetch(`${base}/extension/map-form`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            pageUrl: message.pageUrl || '',
            company: message.company || '',
            jobTitle: message.jobTitle || '',
            fields: message.fields || [],
          }),
        });
        const data = await res.json().catch(() => ({}));
        sendResponse({ ok: res.ok, ...data });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    });
    return true;
  }

  if (message?.type === 'PRE_SUBMIT_CHECK') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ allowed: false, reason: 'Missing JobPilot session token.' });
        return;
      }
      try {
        const qs = message.pageUrl ? `?url=${encodeURIComponent(message.pageUrl)}` : '';
        const res = await fetch(`${base}/extension/pre-submit-check${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        sendResponse(res.ok ? data : { allowed: false, reason: `HTTP ${res.status}` });
      } catch (err) {
        sendResponse({ allowed: false, reason: String(err) });
      }
    });
    return true;
  }

  if (message?.type === 'RESUME_VERIFIED') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ ok: false });
        return;
      }
      try {
        const res = await fetch(`${base}/extension/resume-verified`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            pageUrl: message.pageUrl || '',
            host: message.host || 'unknown',
            note: message.note || '',
          }),
        });
        const data = await res.json().catch(() => ({}));
        sendResponse({ ok: res.ok, ...data });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    });
    return true;
  }

  if (message?.type === 'LOG_FILL_EVENT') {
    getConfig().then(async ({ base, token }) => {
      if (!token) return;
      try {
        await fetch(`${base}/extension/log-fill`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            host: message.host || 'unknown',
            url: message.url || '',
            fieldsFilled: message.fieldsFilled || [],
            resumeAttached: Boolean(message.resumeAttached),
            unknownRequiredCount: message.unknownRequiredCount || 0,
          }),
        });
      } catch {
        // non-blocking
      }
    });
    return false;
  }

  if (message?.type === 'ANSWER_QUESTION') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ ok: false, error: 'Missing token' });
        return;
      }
      try {
        const res = await fetch(`${base}/extension/answer-question`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            question: message.question,
            pageUrl: message.pageUrl || '',
            company: message.company || '',
            jobTitle: message.jobTitle || '',
            fieldKind: message.fieldKind || 'textarea',
          }),
        });
        const data = await res.json().catch(() => ({}));
        sendResponse({ ok: res.ok, ...data });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    });
    return true;
  }

  if (message?.type === 'RECORD_CONFIRMATION') {
    getConfig().then(async ({ base, token }) => {
      if (!token) {
        sendResponse({ ok: false });
        return;
      }
      try {
        const res = await fetch(`${base}/extension/record-confirmation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            pageUrl: message.pageUrl,
            host: message.host,
            snippet: message.snippet || '',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (data?.updated) {
          // If batch auto-apply queue is active, automatically advance to the next prepared job!
          chrome.storage.local.get(['autoApplyQueue'], (qRes) => {
            const q = qRes?.autoApplyQueue;
            if (q?.active && Array.isArray(q.jobs) && q.index + 1 < q.jobs.length) {
              const nextIdx = q.index + 1;
              const nextJob = q.jobs[nextIdx];
              chrome.storage.local.set({ autoApplyQueue: { ...q, index: nextIdx } }, () => {
                chrome.notifications?.create(`jp-next-${Date.now()}`, {
                  type: 'basic',
                  iconUrl: 'icon.png',
                  title: 'JobPilot AI — Applied! Opening Next Job',
                  message: `Confirmed! Moving to ${nextJob.company} — ${nextJob.title} (${nextIdx + 1}/${q.jobs.length}).`,
                  priority: 1,
                });
                setTimeout(() => chrome.tabs.create({ url: nextJob.applyUrl }), 2200);
              });
            }
          });
        }
        sendResponse({ ok: res.ok, ...data });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    });
    return true;
  }
});
