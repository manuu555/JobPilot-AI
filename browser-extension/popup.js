let cachedProfile = null;

function setStatus(msg, isError = false) {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.style.color = isError ? '#fb7185' : '#34d399';
}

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
          setStatus('Open a supported employer application form (Greenhouse, Lever, Ashby, SmartRecruiters, etc.).', true);
          return;
        }
        const list = document.getElementById('previewList');
        const fields = resp?.fields || [];
        if (!fields.length) {
          list.style.display = 'none';
          setStatus('No fillable fields detected on this page.');
          document.getElementById('fillBtn').disabled = false;
          return;
        }
        list.innerHTML = fields
          .map((f) => `<div class="item"><strong>${f.key}:</strong> ${f.value}</div>`)
          .join('');
        list.style.display = 'block';
        document.getElementById('fillBtn').disabled = false;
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
      setStatus(`Filled ${resp.filledCount} field(s)${resTxt}${warnTxt}. Review & hit Submit!`);
    });
  });
});
