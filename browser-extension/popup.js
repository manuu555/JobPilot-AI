let cachedProfile = null;

function setStatus(msg, isError = false) {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.style.color = isError ? '#fb7185' : '#34d399';
}

function renderSubmitPill(enabled) {
  const pill = document.getElementById('submitPill');
  const toggle = document.getElementById('autoSubmitToggle');
  toggle.checked = Boolean(enabled);
  if (enabled) {
    pill.textContent = 'Auto-Submit: ON';
    pill.className = 'pill';
  } else {
    pill.textContent = 'Auto-Submit: OFF';
    pill.className = 'pill warn';
  }
}

function renderQueue(queue) {
  const info = document.getElementById('queueInfo');
  const controls = document.getElementById('queueControls');
  const startBtn = document.getElementById('queueStartBtn');
  if (queue?.active && Array.isArray(queue.jobs) && queue.jobs.length > 0) {
    const cur = queue.jobs[queue.index || 0];
    info.textContent = `Queue ${(queue.index || 0) + 1}/${queue.jobs.length}: ${cur.company} — ${cur.title}`;
    controls.style.display = 'flex';
    startBtn.textContent = 'Restart Queue';
  } else {
    info.textContent = 'Auto-apply all prepared jobs one-by-one in Chrome with live Gemini answers & resume attach.';
    controls.style.display = 'none';
    startBtn.textContent = 'Start Auto-Apply Queue';
  }
}

// Hydrate status pills and active queue on popup open
chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (cfg) => {
  const connPill = document.getElementById('connPill');
  if (cfg?.token) {
    connPill.textContent = 'Connected ✓';
    connPill.className = 'pill';
  } else {
    connPill.textContent = 'Token Needed';
    connPill.className = 'pill warn';
  }
  renderSubmitPill(Boolean(cfg?.autoSubmitEnabled));
});

chrome.runtime.sendMessage({ type: 'GET_QUEUE_STATE' }, (res) => {
  renderQueue(res?.queue || null);
});

document.getElementById('autoSubmitToggle').addEventListener('change', (e) => {
  const enabled = Boolean(e.target.checked);
  chrome.runtime.sendMessage({ type: 'SET_AUTO_SUBMIT', enabled }, (res) => {
    renderSubmitPill(Boolean(res?.autoSubmitEnabled));
    setStatus(
      enabled
        ? 'Permitted Auto-Submit ON (still pauses on OTP, CAPTCHA & legal checks).'
        : 'Review-Only mode ON (fills form & waits for your click).'
    );
  });
});

document.getElementById('queueStartBtn').addEventListener('click', () => {
  setStatus('Loading your prepared applications...');
  chrome.runtime.sendMessage({ type: 'START_QUEUE' }, (res) => {
    if (!res?.ok) {
      setStatus(res?.error || 'Could not start queue.', true);
      return;
    }
    renderQueue(res.queue);
    setStatus(`Opened 1/${res.queue.jobs.length}: ${res.queue.jobs[0].company}. Extension auto-fills on load!`);
  });
});

document.getElementById('queueNextBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'NEXT_IN_QUEUE' }, (res) => {
    if (!res?.ok) {
      setStatus(res?.error || 'No next job.', true);
      return;
    }
    renderQueue(res.queue);
    setStatus(res.done ? 'Queue finished!' : `Opened ${(res.queue.index || 0) + 1}/${res.queue.jobs.length}.`);
  });
});

document.getElementById('queueStopBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_QUEUE' }, () => {
    renderQueue(null);
    setStatus('Queue stopped.');
  });
});

document.getElementById('previewBtn').addEventListener('click', () => {
  setStatus('Scanning form & loading verified profile...');
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab?.id) return;
    chrome.runtime.sendMessage({ type: 'FETCH_PROFILE_PAYLOAD', pageUrl: tab.url }, (res) => {
      if (!res?.ok) {
        setStatus(res?.error || 'Unable to connect to JobPilot AI.', true);
        return;
      }
      cachedProfile = res.profile;
      chrome.tabs.sendMessage(tab.id, { type: 'PREVIEW_AUTOFILL', profile: cachedProfile }, (resp) => {
        if (chrome.runtime.lastError) {
          setStatus('Open a supported employer form (Greenhouse, Lever, Ashby, Stripe, Coinbase, Rubrik, GitLab, etc.).', true);
          return;
        }
        const list = document.getElementById('previewList');
        const fields = resp?.fields || [];
        if (!fields.length) {
          list.style.display = 'none';
          setStatus('No fillable fields detected on this page.');
          return;
        }
        list.innerHTML = fields
          .map((f) => `<div class="item"><strong>${f.key}:</strong> ${f.value}</div>`)
          .join('');
        list.style.display = 'block';
        const extra = resp.hasCaptcha ? ' · CAPTCHA present' : resp.unknownRequiredCount ? ` · ${resp.unknownRequiredCount} custom req.` : '';
        setStatus(`Found ${fields.length} field(s)${cachedProfile.resumeAvailable ? ' + resume' : ''}${extra}.`);
      });
    });
  });
});

document.getElementById('fillBtn').addEventListener('click', () => {
  setStatus('Auto-filling fields & attaching resume...');
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { type: 'APPLY_AUTOFILL' }, (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) {
        setStatus(resp?.error || 'Could not auto-fill this page. Check extension permissions & token.', true);
        return;
      }
      const resTxt = resp.resumeAttached ? ` + attached ${resp.resumeFileName}` : '';
      const warnTxt = resp.unknownRequiredCount ? ` (${resp.unknownRequiredCount} amber field(s) need you)` : '';
      const subTxt = resp.autoSubmitResult?.submitted ? ' · SUBMITTED!' : '';
      setStatus(`Filled ${resp.filledCount} field(s)${resTxt}${warnTxt}${subTxt}`);
    });
  });
});
