chrome.storage.sync.get(['apiBaseUrl', 'authToken', 'autoFillOnLoad', 'autoSubmitEnabled'], (data) => {
  document.getElementById('apiBaseUrl').value = data.apiBaseUrl || 'http://localhost:5000/api';
  document.getElementById('authToken').value = data.authToken || '';
  document.getElementById('autoFillOnLoad').checked = data.autoFillOnLoad !== false;
  document.getElementById('autoSubmitEnabled').checked = Boolean(data.autoSubmitEnabled);
});

document.getElementById('saveBtn').addEventListener('click', () => {
  const apiBaseUrl = document.getElementById('apiBaseUrl').value.trim() || 'http://localhost:5000/api';
  const authToken = document.getElementById('authToken').value.trim();
  const autoFillOnLoad = document.getElementById('autoFillOnLoad').checked;
  const autoSubmitEnabled = document.getElementById('autoSubmitEnabled').checked;
  chrome.storage.sync.set({ apiBaseUrl, authToken, autoFillOnLoad, autoSubmitEnabled }, () => {
    document.getElementById('saved').textContent = autoSubmitEnabled
      ? '✓ Saved! Auto-fill, resume attach & permitted auto-submit enabled.'
      : '✓ Saved! Auto-fill & resume attach active (manual final Submit).';
  });
});
