// JobPilot AI Content Script v2.0
// Auto-fills inputs, textareas (cover letter / tailored answers), selects dropdowns,
// and attaches your decrypted PDF/DOCX resume via DataTransfer API.
//
// Safety guarantees:
//  - Highlights unknown/custom required questions so you answer accurately (never fabricates).
//  - Detects CAPTCHA / human verification and pauses cleanly for you (NEVER bypasses).
//  - Never auto-clicks Submit silently — keeps you in control of the real submission.
//  - Automatically records real employer confirmation pages back into JobPilot Applications.

const INPUT_PATTERNS = [
  { key: 'fullName', rx: /\b(full\s*name|your\s*name|candidate\s*name|^name\*?$)\b/i },
  { key: 'firstName', rx: /\b(first\s*name|given\s*name|fname)\b/i },
  { key: 'lastName', rx: /\b(last\s*name|surname|family\s*name|lname)\b/i },
  { key: 'email', rx: /\b(e-?mail|email\s*address)\b/i },
  { key: 'phone', rx: /\b(phone|mobile|contact\s*number|tel|cell)\b/i },
  { key: 'location', rx: /\b(current\s*location|location|where\s*are\s*you\s*located|city\/state)\b/i },
  { key: 'city', rx: /\b(city|town)\b/i },
  { key: 'country', rx: /\b(country)\b/i },
  { key: 'linkedinUrl', rx: /\blinkedin\b/i },
  { key: 'githubUrl', rx: /\bgithub\b/i },
  { key: 'portfolioUrl', rx: /\b(portfolio|website|personal\s*site|personal\s*url|blog)\b/i },
  { key: 'college', rx: /\b(college|school|institution)\b/i },
  { key: 'university', rx: /\buniversity\b/i },
  { key: 'degree', rx: /\b(degree|qualification)\b/i },
  { key: 'branch', rx: /\b(discipline|major|branch|field\s*of\s*study|specialization)\b/i },
  { key: 'graduationYear', rx: /\b(graduation\s*year|grad\s*year|passing\s*year|end\s*date\s*year|batch)\b/i },
  { key: 'cgpa', rx: /\b(cgpa|gpa|grade)\b/i },
  { key: 'currentCompany', rx: /\b(current\s*company|current\s*employer|most\s*recent\s*company)\b/i },
  { key: 'currentTitle', rx: /\b(current\s*title|current\s*role|job\s*title)\b/i },
  { key: 'currentCtcLpa', rx: /\b(current\s*ctc|current\s*salary|present\s*ctc|current\s*compensation)\b/i },
  { key: 'expectedCtcLpa', rx: /\b(expected\s*ctc|expected\s*salary|desired\s*salary|expected\s*compensation)\b/i },
  { key: 'noticePeriodDays', rx: /\b(notice\s*period|how\s*soon\s*can\s*you\s*(?:join|start))\b/i },
];

const TEXTAREA_PATTERNS = [
  { key: 'coverLetter', rx: /\b(cover\s*letter|letter\s*of\s*interest|additional\s*information|additional\s*details|note\s*to\s*hiring|comments?)\b/i },
  { key: 'whyHire', rx: /\b(why\s*(?:do\s*you\s*want|are\s*you\s*interested|should\s*we\s*hire)|interest\s*in\s*this\s*role)\b/i },
  { key: 'tellAboutYourself', rx: /\b(tell\s*us\s*about\s*yourself|about\s*you|summary|bio)\b/i },
];

function getLabelText(el) {
  const parts = [];
  if (el.id) {
    try {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) parts.push(label.innerText);
    } catch {
      // ignore invalid selector
    }
  }
  const wrapping = el.closest('label');
  if (wrapping) parts.push(wrapping.innerText);
  const fieldContainer = el.closest('.field, .application-question, [data-field], .form-group, fieldset');
  if (fieldContainer) {
    const lbl = fieldContainer.querySelector('label, legend, .application-label, .label');
    if (lbl && lbl.innerText) parts.push(lbl.innerText);
  }
  if (el.getAttribute('aria-label')) parts.push(el.getAttribute('aria-label'));
  if (el.placeholder) parts.push(el.placeholder);
  if (el.name) parts.push(el.name);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function isVisible(el) {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}

function isRequired(el) {
  if (el.required || el.getAttribute('aria-required') === 'true') return true;
  const lbl = getLabelText(el);
  return /\*\s*$/.test(lbl) || /\brequired\b/i.test(lbl);
}

function setNativeValue(el, value, protoObj) {
  const proto = protoObj || (el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype);
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc && desc.set) desc.set.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

function detectFields(profile) {
  const matched = [];
  const unknownRequired = [];

  const inputs = Array.from(
    document.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], input:not([type])')
  );
  for (const el of inputs) {
    if (el.disabled || el.readOnly || !isVisible(el)) continue;
    const label = getLabelText(el);
    let found = false;
    for (const pat of INPUT_PATTERNS) {
      if (pat.rx.test(label) && profile[pat.key]) {
        matched.push({ element: el, fieldKey: pat.key, label, value: String(profile[pat.key]), kind: 'input' });
        found = true;
        break;
      }
    }
    if (!found && isRequired(el) && !el.value.trim()) {
      unknownRequired.push({ element: el, label: label.slice(0, 120) || 'Required field', kind: 'input' });
    }
  }

  const textareas = Array.from(document.querySelectorAll('textarea'));
  for (const el of textareas) {
    if (el.disabled || el.readOnly || !isVisible(el)) continue;
    const label = getLabelText(el);
    let found = false;
    for (const pat of TEXTAREA_PATTERNS) {
      const val = profile[pat.key] || (pat.key === 'coverLetter' ? profile.summary : '');
      if (pat.rx.test(label) && val) {
        matched.push({ element: el, fieldKey: pat.key, label, value: String(val), kind: 'textarea' });
        found = true;
        break;
      }
    }
    if (!found && isRequired(el) && !el.value.trim()) {
      unknownRequired.push({ element: el, label: label.slice(0, 120) || 'Required question', kind: 'textarea' });
    }
  }

  const selects = Array.from(document.querySelectorAll('select'));
  for (const el of selects) {
    if (el.disabled || !isVisible(el)) continue;
    const label = getLabelText(el);
    let desired = '';
    let fieldKey = '';
    if (/\bcountry\b/i.test(label)) {
      desired = profile.country || 'India';
      fieldKey = 'country';
    } else if (/\bdegree|qualification\b/i.test(label)) {
      desired = profile.degree || '';
      fieldKey = 'degree';
    } else if (/\bgraduation\s*year|batch|passing\s*year\b/i.test(label)) {
      desired = profile.graduationYear || '';
      fieldKey = 'graduationYear';
    }
    if (desired) {
      const targetLower = desired.toLowerCase();
      const opt = Array.from(el.options).find(
        (o) =>
          o.value &&
          (o.text.toLowerCase().includes(targetLower) || o.value.toLowerCase() === targetLower)
      );
      if (opt) {
        matched.push({ element: el, fieldKey, label, value: opt.value, displayValue: opt.text, kind: 'select' });
        continue;
      }
    }
    if (isRequired(el) && !el.value) {
      unknownRequired.push({ element: el, label: label.slice(0, 80) || 'Required dropdown' });
    }
  }

  return { matched, unknownRequired };
}

function hasCaptchaPresent() {
  return Boolean(
    document.querySelector(
      'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], .g-recaptcha, .h-captcha, [data-sitekey]'
    )
  );
}

/**
 * Detects OTP / 2FA / verification code challenges on the employer page.
 * NEVER reads, intercepts, logs, or stores any OTP value entered by the candidate.
 */
function hasOtpPromptPresent() {
  const bodySample = (document.body?.innerText || '').slice(0, 4000);
  if (
    /\b(enter\s+(?:the\s+)?(?:otp|verification\s+code|security\s+code|one[- ]time\s+password)|verify\s+your\s+(?:email|phone|identity)\s+code|sms\s+verification\s+code|6[- ]digit\s+code|two[- ]factor\s+authentication)\b/i.test(
      bodySample
    )
  ) {
    return true;
  }
  const inputs = Array.from(document.querySelectorAll('input'));
  return inputs.some((el) => {
    if (!isVisible(el)) return false;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    const lbl = getLabelText(el);
    return ac === 'one-time-code' || /\b(otp|verification\s*code|security\s*code|passcode|2fa)\b/i.test(lbl);
  });
}

function hasSessionExpiredPresent() {
  const bodySample = (document.body?.innerText || '').slice(0, 3000);
  return /\b(session\s+(?:has\s+)?expired|please\s+sign\s+in\s+again|login\s+required\s+to\s+continue|your\s+token\s+has\s+expired|unauthorized\s+—\s+please\s+log\s+in)\b/i.test(
    bodySample
  );
}

function attachCoverLetterFile(coverLetterText) {
  if (!coverLetterText || !coverLetterText.trim()) return { attached: false };
  const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
  const coverInput = fileInputs.find((i) => /cover\s*letter/i.test(getLabelText(i)));
  if (!coverInput) return { attached: false };
  try {
    const file = new File([coverLetterText], 'Cover_Letter.txt', { type: 'text/plain', lastModified: Date.now() });
    const dt = new DataTransfer();
    dt.items.add(file);
    coverInput.files = dt.files;
    coverInput.dispatchEvent(new Event('input', { bubbles: true }));
    coverInput.dispatchEvent(new Event('change', { bubbles: true }));
    return { attached: Boolean(coverInput.files && coverInput.files[0]?.size > 0) };
  } catch {
    return { attached: false };
  }
}

function hasLegalDeclarationsPresent() {
  const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"], input[type="radio"]'));
  for (const el of checkboxes) {
    if (!isVisible(el)) continue;
    const lbl = getLabelText(el);
    if (
      /\b(certify|declare|under penalty|legal|background\s*check|criminal|convicted|non-compete|bond|veteran|disability|eeo|gender|ethnicity|race|authorize.*verify)\b/i.test(
        lbl
      ) &&
      !el.checked
    ) {
      return true;
    }
  }
  return false;
}

function findResumeInput() {
  const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
  if (!fileInputs.length) return null;
  return fileInputs.find((i) => /resume|cv/i.test(getLabelText(i))) || fileInputs[0];
}

function parseResumeConstraintsFromInput(input) {
  if (!input) return { accept: '', maxSizeBytes: null };
  const rawAccept = (input.getAttribute('accept') || '').trim();
  const normalizedExts = rawAccept
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((tok) => {
      if (tok === 'application/pdf') return '.pdf';
      if (tok.includes('wordprocessingml') || tok === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return '.docx';
      return tok.startsWith('.') ? tok : '';
    })
    .filter(Boolean);

  const label = getLabelText(input);
  let maxSizeBytes = null;
  const mbMatch = label.match(/(?:max(?:imum)?|up\s*to|limit)[^0-9]{0,12}(\d+(?:\.\d+)?)\s*mb/i);
  const kbMatch = label.match(/(?:max(?:imum)?|up\s*to|limit)[^0-9]{0,12}(\d+)\s*kb/i);
  if (mbMatch) maxSizeBytes = Math.round(Number(mbMatch[1]) * 1024 * 1024);
  else if (kbMatch) maxSizeBytes = Math.round(Number(kbMatch[1]) * 1024);

  return {
    accept: Array.from(new Set(normalizedExts)).join(','),
    maxSizeBytes,
  };
}

function base64ToFile(base64, fileName, mimeType) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], fileName, { type: mimeType || 'application/pdf', lastModified: Date.now() });
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function attachAndVerifyResume(resumeData, maxRetries = 2) {
  if (!resumeData?.base64) {
    return { attached: false, verified: false, fileName: null, reason: 'No approved resume payload returned.' };
  }

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    const resumeInput = findResumeInput();
    if (!resumeInput) {
      if (attempt <= maxRetries) {
        await waitMs(450 * attempt);
        continue;
      }
      return { attached: false, verified: false, fileName: resumeData.fileName, reason: 'Resume file input not found on page.' };
    }

    const constraints = parseResumeConstraintsFromInput(resumeInput);
    const ext = `.${(resumeData.fileName.split('.').pop() || '').toLowerCase()}`;
    if (constraints.accept) {
      const allowed = constraints.accept.split(',').filter(Boolean);
      if (allowed.length && !allowed.includes(ext)) {
        return {
          attached: false,
          verified: false,
          fileName: resumeData.fileName,
          constraintMismatch: true,
          reason: `Form accepts ${allowed.join(', ')} only, got ${ext}.`,
        };
      }
    }
    if (constraints.maxSizeBytes && resumeData.sizeBytes > constraints.maxSizeBytes) {
      return {
        attached: false,
        verified: false,
        fileName: resumeData.fileName,
        constraintMismatch: true,
        reason: `Resume (${(resumeData.sizeBytes / 1024 / 1024).toFixed(2)} MB) exceeds form limit (${(constraints.maxSizeBytes / 1024 / 1024).toFixed(1)} MB).`,
      };
    }

    try {
      const file = base64ToFile(resumeData.base64, resumeData.fileName, resumeData.mimeType);
      const dt = new DataTransfer();
      dt.items.add(file);
      resumeInput.files = dt.files;
      resumeInput.dispatchEvent(new Event('input', { bubbles: true }));
      resumeInput.dispatchEvent(new Event('change', { bubbles: true }));

      // Strict post-attach verification: confirm browser actually accepted the FileList entry
      const attachedFile = resumeInput.files && resumeInput.files[0];
      const verified = Boolean(
        attachedFile &&
          attachedFile.name === resumeData.fileName &&
          attachedFile.size > 0
      );
      if (verified) {
        resumeInput.closest('div, label, section')?.classList.add('jobpilot-filled-file');
        return {
          attached: true,
          verified: true,
          fileName: resumeData.fileName,
          versionLabel: resumeData.versionLabel || null,
          reason: resumeData.selectionReason || 'Verified file attached.',
        };
      }
    } catch (err) {
      if (attempt > maxRetries) {
        return {
          attached: false,
          verified: false,
          fileName: resumeData.fileName,
          reason: `Browser blocked file attach: ${String(err)}`,
        };
      }
    }
    await waitMs(350 * attempt);
  }

  return {
    attached: false,
    verified: false,
    fileName: resumeData.fileName,
    reason: 'Resume attachment could not be verified after retries.',
  };
}

function renderAssistHud(state) {
  let hud = document.getElementById('jobpilot-assist-hud');
  if (!hud) {
    hud = document.createElement('div');
    hud.id = 'jobpilot-assist-hud';
    document.body.appendChild(hud);
  }
  const warnings = [];
  if (state.autoAnsweredCount > 0) {
    warnings.push(`✨ Auto-wrote ${state.autoAnsweredCount} custom question answer(s) from your real profile — skim quickly before submitting.`);
  }
  if (state.unknownRequiredCount > 0) {
    warnings.push(`⚠ ${state.unknownRequiredCount} sensitive/custom field(s) highlighted in amber — answer yourself.`);
  }
  if (state.resumeError) {
    warnings.push(`📎 Resume issue: ${state.resumeError} — application moved to Pending Review.`);
  }
  if (state.hasLegal) {
    warnings.push('⚖ Legal/declaration checkbox detected — review and tick it yourself.');
  }
  if (state.hasCaptcha) {
    warnings.push('🛡 Human verification / CAPTCHA detected — please complete it directly.');
  }
  hud.innerHTML = `
    <div class="jp-hud-head">
      <div class="jp-hud-brand">
        <span class="jp-dot"></span>
        <strong>JobPilot Assist</strong>
      </div>
      <button id="jp-hud-close" title="Minimize">×</button>
    </div>
    <div class="jp-hud-body">
      <div class="jp-stat-row">
        <span>Fields auto-filled</span>
        <strong>${state.filledCount}</strong>
      </div>
      <div class="jp-stat-row">
        <span>Resume file</span>
        <strong class="${state.resumeVerified ? 'jp-ok' : 'jp-muted'}">${state.resumeVerified ? `✓ ${state.resumeFileName}${state.resumeVersion ? ` (${state.resumeVersion})` : ''}` : 'Attach manually'}</strong>
      </div>
      ${state.matchedJob ? `<div class="jp-job-tag">Matched: ${state.matchedJob}</div>` : ''}
      ${warnings.map((w) => `<div class="jp-warn">${w}</div>`).join('')}
      <div class="jp-actions">
        <button id="jp-hud-refill" type="button">Re-Fill All Fields</button>
      </div>
      <p class="jp-note">Review highlighted answers, then click Submit on this form. Confirmation syncs back automatically.</p>
    </div>
  `;
  hud.querySelector('#jp-hud-close')?.addEventListener('click', () => hud.remove());
  hud.querySelector('#jp-hud-refill')?.addEventListener('click', () => runAutoFillPipeline(true));
}

function fetchProfileAndResume() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'FETCH_PROFILE_PAYLOAD', pageUrl: window.location.href }, (pRes) => {
      if (!pRes?.ok) {
        resolve({ ok: false, error: pRes?.error || 'Could not load profile' });
        return;
      }
      if (!pRes.profile?.resumeAvailable) {
        resolve({ ok: true, profile: pRes.profile, resume: null, resumeFetchError: 'No approved resume uploaded yet.' });
        return;
      }
      const resumeInput = findResumeInput();
      const constraints = parseResumeConstraintsFromInput(resumeInput);
      chrome.runtime.sendMessage(
        {
          type: 'FETCH_RESUME_FILE',
          pageUrl: window.location.href,
          accept: constraints.accept,
          maxSizeBytes: constraints.maxSizeBytes,
        },
        (rRes) => {
          resolve({
            ok: true,
            profile: pRes.profile,
            resume: rRes?.ok ? rRes.file : null,
            resumeFetchError: rRes?.ok ? null : rRes?.error || 'Could not fetch JD-matched resume.',
          });
        }
      );
    });
  });
}

let activePauseState = null;

function notifyPausedReview(reason, detail, resumeId, savedFormState) {
  if (reason === 'otp_required' || reason === 'captcha_detected' || reason === 'session_expired') {
    activePauseState = reason;
  }
  chrome.runtime.sendMessage({
    type: 'PAUSE_APPLICATION',
    pageUrl: window.location.href,
    host: window.location.host,
    reason,
    detail,
    resumeId,
    savedFormState,
  });
}

function checkChallengeClearedAndResume() {
  if (!activePauseState) return;
  const stillBlocked =
    (activePauseState === 'otp_required' && hasOtpPromptPresent()) ||
    (activePauseState === 'captcha_detected' && hasCaptchaPresent()) ||
    (activePauseState === 'session_expired' && hasSessionExpiredPresent());
  if (!stillBlocked) {
    const cleared = activePauseState;
    activePauseState = null;
    chrome.runtime.sendMessage({
      type: 'RESUME_VERIFIED',
      pageUrl: window.location.href,
      host: window.location.host,
      note: `${cleared.replace(/_/g, ' ')} cleared on employer page — workflow ready to continue.`,
    });
  }
}

function collectFormDescriptors() {
  const fields = [];
  const elementsById = new Map();
  let seq = 0;

  const inputs = Array.from(
    document.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], input:not([type])')
  );
  for (const el of inputs) {
    if (el.disabled || el.readOnly || !isVisible(el)) continue;
    const id = el.id || el.name || `jp_f_${++seq}`;
    if (!el.value.trim()) {
      elementsById.set(id, { el, kind: 'input' });
      fields.push({
        fieldId: id,
        label: getLabelText(el).slice(0, 300),
        kind: 'input',
        inputType: (el.type || 'text').toLowerCase(),
        required: isRequired(el),
      });
    }
  }

  const textareas = Array.from(document.querySelectorAll('textarea'));
  for (const el of textareas) {
    if (el.disabled || el.readOnly || !isVisible(el)) continue;
    const id = el.id || el.name || `jp_t_${++seq}`;
    if (!el.value.trim()) {
      elementsById.set(id, { el, kind: 'textarea' });
      fields.push({
        fieldId: id,
        label: getLabelText(el).slice(0, 300),
        kind: 'textarea',
        required: isRequired(el),
      });
    }
  }

  const selects = Array.from(document.querySelectorAll('select'));
  for (const el of selects) {
    if (el.disabled || !isVisible(el) || el.value) continue;
    const id = el.id || el.name || `jp_s_${++seq}`;
    const options = Array.from(el.options)
      .filter((o) => o.value)
      .map((o) => ({ value: o.value, label: (o.text || o.value).trim() }));
    elementsById.set(id, { el, kind: 'select' });
    fields.push({
      fieldId: id,
      label: getLabelText(el).slice(0, 300),
      kind: 'select',
      required: isRequired(el),
      options: options.slice(0, 100),
    });
  }

  return { fields, elementsById };
}

function requestGeminiFormMapping(fields, company, jobTitle) {
  return new Promise((resolve) => {
    if (!fields.length) {
      resolve({ ok: true, mappings: [] });
      return;
    }
    chrome.runtime.sendMessage(
      { type: 'MAP_FORM', pageUrl: window.location.href, company, jobTitle, fields },
      (resp) => resolve(resp || { ok: false, mappings: [] })
    );
  });
}

function findSubmitButton() {
  const candidates = Array.from(
    document.querySelectorAll('button[type="submit"], input[type="submit"], button')
  );
  const blockRx = /\b(save|draft|cancel|back|previous|login|sign\s*in|register|upload|attach|preview|delete|remove|close|re-?fill)\b/i;
  const allowRx = /\b(submit(\s+application)?|apply(\s+now)?|send\s+application|complete\s+application)\b/i;

  for (const btn of candidates) {
    if (btn.disabled || !isVisible(btn)) continue;
    const text = (btn.innerText || btn.value || btn.getAttribute('aria-label') || '').trim();
    if (!text || blockRx.test(text)) continue;
    if (btn.type === 'submit' && (allowRx.test(text) || text.length <= 24)) return btn;
    if (allowRx.test(text)) return btn;
  }
  return null;
}

function validateBeforeSubmit(resumeInputPresent, resumeVerified, blockers) {
  const missing = [];
  if (blockers.isSessionExpired) missing.push('Employer session expired.');
  if (blockers.hasOtp) missing.push('OTP verification required.');
  if (blockers.hasCaptcha) missing.push('CAPTCHA verification required.');
  if (blockers.hasLegal) missing.push('Unchecked legal/compliance declaration.');
  if (blockers.unknownRequiredCount > 0) missing.push(`${blockers.unknownRequiredCount} unknown required field(s).`);
  if (resumeInputPresent && !resumeVerified) missing.push('Mandatory resume attachment not verified.');

  const reqControls = Array.from(document.querySelectorAll('input, textarea, select')).filter(
    (el) => !el.disabled && isVisible(el) && isRequired(el) && el.type !== 'file' && el.type !== 'hidden'
  );
  for (const el of reqControls) {
    if (el.type === 'checkbox' || el.type === 'radio') {
      if (el.type === 'checkbox' && !el.checked) missing.push(`Unchecked required box: ${getLabelText(el).slice(0, 60)}`);
      continue;
    }
    if (!String(el.value || '').trim()) {
      missing.push(`Missing required field: ${getLabelText(el).slice(0, 60)}`);
    } else if (typeof el.checkValidity === 'function' && !el.checkValidity()) {
      missing.push(`Invalid value in: ${getLabelText(el).slice(0, 60)}`);
    }
  }
  return { valid: missing.length === 0, issues: missing };
}

function detectSubmissionErrorBanner() {
  const alerts = Array.from(
    document.querySelectorAll('[role="alert"], .error, .alert-danger, .form-error, .field-error')
  );
  for (const a of alerts) {
    if (!isVisible(a)) continue;
    const t = (a.innerText || '').trim();
    if (t && /\b(error|required|invalid|failed|unable|missing|try again|please enter|please select)\b/i.test(t)) {
      return t.slice(0, 220);
    }
  }
  return null;
}

function checkPreSubmitAllowed() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'PRE_SUBMIT_CHECK', pageUrl: window.location.href }, (resp) =>
      resolve(resp || { allowed: false, reason: 'Pre-submit check unavailable.' })
    );
  });
}

let submissionAttempted = false;

async function attemptPermittedAutoSubmit(submitBtn) {
  if (submissionAttempted) return { submitted: false, reason: 'Already attempted — duplicate submit prevented.' };
  const gate = await checkPreSubmitAllowed();
  if (!gate?.allowed) {
    return { submitted: false, reason: gate?.reason || 'Blocked by pre-submit safety check.' };
  }
  submissionAttempted = true;
  submitBtn.click();
  await waitMs(1800);
  const errBanner = detectSubmissionErrorBanner();
  if (errBanner) {
    return { submitted: false, error: errBanner };
  }
  checkConfirmation();
  return { submitted: true };
}

function askBackendToAnswer(question, pageUrl, company, jobTitle, fieldKind) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: 'ANSWER_QUESTION', question, pageUrl, company, jobTitle, fieldKind },
      (resp) => resolve(resp || { ok: false })
    );
  });
}

async function runAutoFillPipeline(force = false) {
  const formControls = document.querySelectorAll('input, textarea, select').length;
  if (!force && formControls < 3) return { ok: false, filledCount: 0 };

  const data = await fetchProfileAndResume();
  if (!data.ok) {
    if (force) return data;
    return { ok: false };
  }

  const scan = detectFields(data.profile);
  const filled = [];
  for (const m of scan.matched) {
    if (m.kind === 'select') {
      m.element.value = m.value;
      m.element.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      setNativeValue(m.element, m.value);
    }
    m.element.classList.add('jobpilot-filled');
    filled.push(m.fieldKey);
  }

  // Stage 2: Ask backend Gemini structured JSON mapper for any remaining empty fields (incl. dropdowns & explicit CTC/notice)
  const descriptors = collectFormDescriptors();
  const matchedCompany = data.profile.matchedApplication?.company || '';
  const matchedTitle = data.profile.matchedApplication?.jobTitle || '';
  if (descriptors.fields.length > 0) {
    const mapRes = await requestGeminiFormMapping(descriptors.fields, matchedCompany, matchedTitle);
    for (const m of mapRes.mappings || []) {
      if (m.skip || !m.value || m.value.startsWith('__ATTACH_')) continue;
      const ref = descriptors.elementsById.get(m.fieldId);
      if (!ref || ref.el.value?.trim()) continue;
      if (ref.kind === 'select') {
        const optVal = m.optionValue || m.value;
        const exists = Array.from(ref.el.options).find((o) => o.value === optVal || o.text === m.value);
        if (!exists) continue; // strict validation against actual form options
        ref.el.value = exists.value;
        ref.el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        setNativeValue(ref.el, m.value);
      }
      ref.el.classList.add('jobpilot-filled');
      filled.push(`${m.source}:${m.fieldId}`);
    }
  }

  // Automatically generate truthful answers for remaining open-ended required questions (up to 6 per page)
  const stillUnknown = [];
  let autoAnsweredCount = 0;

  for (const u of scan.unknownRequired) {
    if (u.element.value?.trim()) continue; // filled by Gemini mapper above
    if ((u.kind === 'textarea' || (u.kind === 'input' && u.label.length >= 14)) && autoAnsweredCount < 6) {
      const ans = await askBackendToAnswer(u.label, window.location.href, matchedCompany, matchedTitle, u.kind);
      if (ans?.ok && !ans.skipped && ans.answer) {
        setNativeValue(u.element, ans.answer);
        u.element.classList.add('jobpilot-filled');
        autoAnsweredCount += 1;
        filled.push(`ai_q_${autoAnsweredCount}`);
        continue;
      }
    }
    u.element.classList.add('jobpilot-needs-review');
    stillUnknown.push(u);
  }

  const resumeResult = data.resume
    ? await attachAndVerifyResume(data.resume, 2)
    : { attached: false, verified: false, fileName: null, reason: data.resumeFetchError || null };
  const coverLetterAttach = attachCoverLetterFile(data.profile.coverLetter);
  const hasOtp = hasOtpPromptPresent();
  const hasCaptcha = hasCaptchaPresent();
  const isSessionExpired = hasSessionExpiredPresent();
  const hasLegal = hasLegalDeclarationsPresent();

  const savedFormState = {
    currentStep: isSessionExpired
      ? 'session_expired'
      : hasOtp
      ? 'otp_verification'
      : hasCaptcha
      ? 'captcha_verification'
      : hasLegal
      ? 'legal_declaration'
      : stillUnknown.length > 0
      ? 'manual_questions'
      : 'ready_to_submit',
    filledFields: filled,
    resumeAttached: resumeResult.verified,
    resumeFileName: resumeResult.fileName || undefined,
    coverLetterAttached: coverLetterAttach.attached,
    missingFields: stillUnknown.map((u) => u.label.slice(0, 80)),
  };

  if (isSessionExpired) {
    notifyPausedReview('session_expired', 'Employer portal session expired — sign in again to continue.', undefined, savedFormState);
  } else if (hasOtp) {
    notifyPausedReview('otp_required', 'OTP verification required — enter the code directly on this employer page.', undefined, savedFormState);
  } else if (hasCaptcha) {
    notifyPausedReview('captcha_detected', 'CAPTCHA / human verification detected on employer form.', undefined, savedFormState);
  } else if (data.resume && !resumeResult.verified) {
    notifyPausedReview(
      resumeResult.constraintMismatch ? 'resume_constraint_mismatch' : 'resume_attach_failed',
      resumeResult.reason,
      data.resume.resumeId,
      savedFormState
    );
  } else if (hasLegal) {
    notifyPausedReview('legal_declaration', 'Legal or compliance checkbox requires manual confirmation.', undefined, savedFormState);
  } else if (stillUnknown.length > 0) {
    notifyPausedReview('unknown_question', `${stillUnknown.length} unknown/sensitive required field(s) remain.`, undefined, savedFormState);
  }

  if (filled.length > 0 || resumeResult.attached || hasOtp || hasCaptcha || isSessionExpired || resumeResult.reason || force) {
    renderAssistHud({
      filledCount: filled.length,
      autoAnsweredCount,
      resumeAttached: resumeResult.attached,
      resumeVerified: resumeResult.verified,
      resumeVersion: resumeResult.versionLabel || data.resume?.versionLabel || null,
      resumeFileName: resumeResult.fileName,
      resumeError: resumeResult.verified ? null : resumeResult.reason,
      unknownRequiredCount: stillUnknown.length,
      hasCaptcha: hasCaptcha || hasOtp || isSessionExpired,
      hasLegal,
      matchedJob: data.profile.matchedApplication
        ? `${data.profile.matchedApplication.company} — ${data.profile.matchedApplication.jobTitle}`
        : null,
    });
    chrome.runtime.sendMessage({
      type: 'LOG_FILL_EVENT',
      host: window.location.host,
      url: window.location.href,
      fieldsFilled: filled,
      resumeAttached: resumeResult.verified,
      unknownRequiredCount: stillUnknown.length,
    });
  }

  const resumeInputPresent = Boolean(findResumeInput());
  const validation = validateBeforeSubmit(resumeInputPresent, resumeResult.verified, {
    isSessionExpired,
    hasOtp,
    hasCaptcha,
    hasLegal,
    unknownRequiredCount: stillUnknown.length,
  });

  // Optional final submission stage — ONLY when explicitly opted-in, 100% valid, zero blockers, & backend permits!
  let autoSubmitResult = null;
  const cfg = await new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (c) => resolve(c || {}))
  );
  if (cfg.autoSubmitEnabled && validation.valid && !submissionAttempted) {
    const submitBtn = findSubmitButton();
    if (submitBtn) {
      autoSubmitResult = await attemptPermittedAutoSubmit(submitBtn);
      if (autoSubmitResult?.error) {
        notifyPausedReview(
          'unknown_question',
          `Submission error detected on form: ${autoSubmitResult.error}`,
          undefined,
          savedFormState
        );
      }
    }
  }

  return {
    ok: true,
    filledCount: filled.length,
    autoAnsweredCount,
    fields: filled,
    resumeAttached: resumeResult.attached,
    resumeVerified: resumeResult.verified,
    coverLetterAttached: coverLetterAttach.attached,
    resumeVersion: resumeResult.versionLabel || data.resume?.versionLabel || null,
    resumeFileName: resumeResult.fileName,
    resumeError: resumeResult.verified ? null : resumeResult.reason,
    unknownRequiredCount: stillUnknown.length,
    validation,
    autoSubmitResult,
    hasOtp,
    hasCaptcha,
    isSessionExpired,
    hasLegal,
  };
}

// Listen to popup actions
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'PREVIEW_AUTOFILL') {
    const scan = detectFields(message.profile || {});
    sendResponse({
      fields: scan.matched.map((m) => ({
        key: m.fieldKey,
        label: m.label.slice(0, 50),
        value: m.displayValue || String(m.value).slice(0, 60),
      })),
      unknownRequiredCount: scan.unknownRequired.length,
      hasCaptcha: hasCaptchaPresent(),
    });
    return true;
  }

  if (message?.type === 'APPLY_AUTOFILL') {
    runAutoFillPipeline(true).then((result) => sendResponse(result));
    return true;
  }
});

// Detect genuine ATS confirmation page & automatically sync back to JobPilot Applications
let confirmationSent = false;
function checkConfirmation() {
  if (confirmationSent) return;
  const txt = (document.body?.innerText || '').slice(0, 3500);
  const rx = /thank you for applying|application (?:has been )?(?:submitted|received)|we have received your application|your application is complete/i;
  const match = txt.match(rx);
  const refMatch = txt.match(/(?:application|reference|confirmation)\s*(?:id|number|#|ref)[:\s#-]*([A-Z0-9-]{4,24})/i);
  const snippet = refMatch ? `${match?.[0] || 'Confirmed'} (Ref: ${refMatch[1]})` : match?.[0] || '';
  if (match && !document.getElementById('jobpilot-confirm-banner')) {
    confirmationSent = true;
    const banner = document.createElement('div');
    banner.id = 'jobpilot-confirm-banner';
    banner.innerHTML =
      '<strong style="color:#34d399;display:block;margin-bottom:3px;">Application Confirmed by Employer</strong>Syncing confirmed status back to JobPilot AI & check your email for the official company receipt.';
    document.body.appendChild(banner);
    chrome.runtime.sendMessage(
      {
        type: 'RECORD_CONFIRMATION',
        pageUrl: window.location.href,
        host: window.location.host,
        snippet,
      },
      (resp) => {
        if (resp?.updated) {
          banner.innerHTML =
            '<strong style="color:#34d399;display:block;margin-bottom:3px;">✓ Synced as Applied in JobPilot AI</strong>Check your email inbox for the official confirmation receipt from this company.';
        }
      }
    );
  }
}

// Auto-run on page load if enabled in Extension Options
chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (cfg) => {
  checkConfirmation();
  if (cfg?.token && cfg.autoFillOnLoad) {
    // Allow React/SPA ATS forms a moment to render inputs
    setTimeout(() => runAutoFillPipeline(false), 1200);
  }
});

// Re-check confirmation text and cleared OTP/CAPTCHA challenges for SPA forms
const obs = new MutationObserver(() => {
  checkConfirmation();
  checkChallengeClearedAndResume();
});
if (document.body) {
  obs.observe(document.body, { childList: true, subtree: true });
}
