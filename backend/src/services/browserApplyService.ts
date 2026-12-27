import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { db } from '../db/database.js';
import { generateApplicationAnswer, mapFormFieldsWithAi } from './aiClient.js';
import type { FormFieldDescriptor } from './formMappingService.js';
import {
  selectBestResumeForJob,
  verifyResumeBufferForSubmission,
} from './resumeSelectionService.js';
import {
  commitDailySlot,
  DEFAULT_DAILY_LIMIT,
  getIstDateKey,
  reserveDailySlot,
  SUCCESSFUL_STATUSES,
  withSubmissionLock,
} from './quotaService.js';
import {
  emitSmartNotification,
  pauseApplicationForHumanAction,
} from './applicationWorkflowService.js';
import { recordAudit } from './auditService.js';
import { logger } from '../utils/logger.js';
import type {
  ApplicationDoc,
  AutomationRuleDoc,
  CandidateProfileDoc,
  JobDoc,
  PendingActionType,
} from '../models/types.js';

export interface BrowserJobRunItem {
  applicationId: string;
  jobId: string;
  company: string;
  title: string;
  applyUrl: string;
  status:
    | 'queued'
    | 'filling'
    | 'waiting_human'
    | 'applied'
    | 'paused_otp'
    | 'paused_captcha'
    | 'paused_legal'
    | 'paused_login'
    | 'paused_review'
    | 'ready_open'
    | 'closed_listing'
    | 'failed'
    | 'skipped';
  filledCount: number;
  resumeAttached: boolean;
  coverLetterAttached: boolean;
  missingFields: string[];
  confirmationId?: string;
  message: string;
}

export interface BrowserApplySession {
  running: boolean;
  stopRequested: boolean;
  skipRequested: boolean;
  browserOpen: boolean;
  autoSubmit: boolean;
  startedAt: string;
  finishedAt?: string;
  currentIndex: number;
  totalJobs: number;
  currentStep: string;
  logs: string[];
  items: BrowserJobRunItem[];
}

const sessionsByUser = new Map<string, BrowserApplySession>();
const activeBrowsersByUser = new Map<string, Browser>();

function findSystemChromePath(): string | null {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.CHROME_EXECUTABLE_PATH || '',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function getBrowserApplyStatus(userId: string): BrowserApplySession | null {
  return sessionsByUser.get(userId) || null;
}

export function stopBrowserApply(userId: string): { ok: boolean; message: string } {
  const session = sessionsByUser.get(userId);
  if (!session || !session.running) {
    return { ok: true, message: 'No active browser run.' };
  }
  session.stopRequested = true;
  session.skipRequested = true;
  session.currentStep = 'Stopping after current job...';
  pushLog(session, 'Stop requested by user.');
  return { ok: true, message: 'Stopping run.' };
}

export function skipCurrentBrowserJob(userId: string): { ok: boolean; message: string } {
  const session = sessionsByUser.get(userId);
  if (!session || !session.running) {
    return { ok: false, message: 'No active browser run.' };
  }
  session.skipRequested = true;
  pushLog(session, 'Skipping current job and moving to next...');
  return { ok: true, message: 'Skipping to next job.' };
}

function pushLog(session: BrowserApplySession, msg: string) {
  const ts = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });
  session.logs.push(`[${ts}] ${msg}`);
  if (session.logs.length > 100) session.logs.shift();
}

/**
 * Resolves the best direct official application URL(s) for a job.
 * - For Greenhouse: prefers the official `embed/job_app?for=<board>&token=<id>` URL FIRST
 *   (loads the real form directly without marketing-site WAF/Turnstile wrappers like Coinbase/Rubrik!).
 * - For Lever: ensures `/apply` suffix.
 * - For Ashby: ensures `/application` suffix.
 */
function buildCandidateUrls(job: JobDoc, boardIdentifier?: string): string[] {
  const urls: string[] = [];
  const ghJidFromUrl = job.applyUrl?.match(/[?&](?:gh_jid|token)=([0-9]+)/i)?.[1];
  const ghJobId = job.sourceJobId || ghJidFromUrl;
  if ((job.sourceType === 'greenhouse' || Boolean(ghJidFromUrl)) && ghJobId) {
    const board = (boardIdentifier || (job.company || '').toLowerCase().replace(/[^a-z0-9]/g, '')).trim();
    if (board) {
      urls.push(
        `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(board)}&token=${encodeURIComponent(ghJobId)}`
      );
      urls.push(
        `https://job-boards.greenhouse.io/${encodeURIComponent(board)}/jobs/${encodeURIComponent(ghJobId)}`
      );
    }
  } else if (job.sourceType === 'lever' && job.applyUrl) {
    const clean = job.applyUrl.replace(/\/+$/, '');
    urls.push(clean.endsWith('/apply') ? clean : `${clean}/apply`);
  } else if (job.sourceType === 'ashby' && job.applyUrl) {
    const clean = job.applyUrl.replace(/\/+$/, '');
    urls.push(clean.endsWith('/application') ? clean : `${clean}/application`);
  }
  if (job.applyUrl && !urls.includes(job.applyUrl)) {
    urls.push(job.applyUrl);
  }
  return urls.filter((u) => /^https?:\/\//i.test(u));
}

// Pure JS string (avoids tsx/esbuild injecting __name(...) helper inside browser context!)
const COUNT_VISIBLE_FIELDS_JS = `(() => {
  var els = document.querySelectorAll('input, textarea, select');
  var c = 0;
  for (var i = 0; i < els.length; i++) {
    var r = els[i].getBoundingClientRect();
    if (r.width > 0 && r.height > 0) c++;
  }
  return c;
})()`;

const SCAN_FRAME_JS = `(() => {
  function getLabel(el) {
    var parts = [];
    var id = el.getAttribute('id');
    if (id) {
      try {
        var lbl = document.querySelector('label[for="' + id.replace(/"/g, '\\\\"') + '"]');
        if (lbl && lbl.textContent) parts.push(lbl.textContent);
      } catch (e) {}
    }
    var wrap = el.closest('label');
    if (wrap && wrap.textContent) parts.push(wrap.textContent);
    var container = el.closest('.field, .application-question, .select__control, [data-field], .form-group, fieldset, .input-wrapper, .field-wrapper');
    if (container) {
      var clbl = container.querySelector('label, legend, .application-label, .label');
      if (clbl && clbl.textContent) parts.push(clbl.textContent);
    }
    var aria = el.getAttribute('aria-label');
    if (aria) parts.push(aria);
    var ph = el.getAttribute('placeholder');
    if (ph) parts.push(ph);
    var name = el.getAttribute('name');
    if (name) parts.push(name);
    if (id) parts.push(id);
    return parts.join(' ').replace(/\\s+/g, ' ').trim().slice(0, 320);
  }

  function isVisible(el) {
    var r = el.getBoundingClientRect();
    var s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  }

  var descriptors = [];
  var counter = 0;
  var resumeInputCount = 0;
  var coverLetterFileCount = 0;
  var uncheckedLegalCount = 0;
  var uncheckedLegalLabels = [];
  var allEls = document.querySelectorAll('input, textarea, select');

  for (var i = 0; i < allEls.length; i++) {
    var el = allEls[i];
    var tag = el.tagName.toLowerCase();
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    var clsStr = (el.className || '').toString();
    if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset' || type === 'search') continue;
    if (el.disabled || el.readOnly) continue;
    // Skip React-Select hidden phantom validation inputs (e.g. Greenhouse remix-css-*-requiredInput)
    if (clsStr.indexOf('requiredInput') !== -1 || clsStr.indexOf('g-recaptcha') !== -1) continue;

    var idAttr = (el.getAttribute('id') || '').toLowerCase();
    if (idAttr.indexOf('iti-') === 0 || idAttr.indexOf('vendor-search') !== -1 || idAttr.indexOf('ot-group') === 0 || idAttr.indexOf('select-all-') === 0 || idAttr === 'chkbox-id' || idAttr.indexOf('g-recaptcha') === 0) continue;

    if (type === 'file') {
      var flbl = getLabel(el);
      var fidFile = 'jp_file_' + counter++;
      el.setAttribute('data-jp-fid', fidFile);
      if (/cover\\s*letter/i.test(flbl) || idAttr.indexOf('cover') !== -1) {
        coverLetterFileCount++;
        descriptors.push({
          fieldId: fidFile,
          selectorHint: '[data-jp-fid="' + fidFile + '"]',
          label: flbl || 'Cover Letter',
          kind: 'file',
          isCoverLetter: true,
          required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true'
        });
      } else {
        resumeInputCount++;
        descriptors.push({
          fieldId: fidFile,
          selectorHint: '[data-jp-fid="' + fidFile + '"]',
          label: flbl || 'Resume',
          kind: 'file',
          isCoverLetter: false,
          required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true'
        });
      }
      continue;
    }

    if (!isVisible(el)) continue;
    var lbl = getLabel(el);
    var required = el.hasAttribute('required') || el.getAttribute('aria-required') === 'true' || /\\*\\s*$/.test(lbl);

    if (type === 'checkbox') {
      var directLbl = '';
      var cbIdAttr = el.getAttribute('id') || '';
      if (cbIdAttr) {
        try {
          var directLblEl = document.querySelector('label[for="' + cbIdAttr.replace(/"/g, '\\\\"') + '"]');
          if (directLblEl && directLblEl.textContent) directLbl = directLblEl.textContent.replace(/\\s+/g, ' ').trim();
        } catch (e) {}
      }
      if (!directLbl) {
        var directWrap = el.closest('label');
        if (directWrap && directWrap.textContent) directLbl = directWrap.textContent.replace(/\\s+/g, ' ').trim();
      }
      var cbGroup = el.closest('fieldset, .checkbox-group, .application--questions > div, .field');
      var legendEl = cbGroup ? cbGroup.querySelector('legend, .checkbox__description, .application-label') : null;
      var cbLegend = ((legendEl && legendEl.textContent) || el.getAttribute('description') || '').replace(/\\s+/g, ' ').trim();
      var cbName = el.getAttribute('name') || '';
      var cbFull = ((cbGroup && cbGroup.innerText) || lbl || '').replace(/\\s+/g, ' ').trim().slice(0, 220);
      var cbFid = 'jp_cb_' + counter++;
      el.setAttribute('data-jp-fid', cbFid);

      var isCurrentRoleCb = cbIdAttr.indexOf('current-role-') === 0 || /^current\\s+role$/i.test(directLbl || lbl);
      var isCountryOption = Boolean(
        cbGroup &&
          cbName.indexOf('[]') !== -1 &&
          /\\b(country|countries|anticipate\\s+working|reside|work\\s+in)\\b/i.test(cbLegend || cbFull) &&
          directLbl
      );
      var isConsentCb =
        required &&
        !el.checked &&
        !isCountryOption &&
        !isCurrentRoleCb &&
        /(agree|certify|declare|consent|acknowledge|terms|privacy|confidential|gdpr|demographic|accurate|penalty|non-compete)/i.test(cbFull);

      if (isCurrentRoleCb && !el.checked) {
        descriptors.push({
          fieldId: cbFid,
          selectorHint: '[data-jp-fid="' + cbFid + '"]',
          label: directLbl || 'Current role',
          kind: 'checkbox',
          isCurrentRoleCb: true,
          cbGroupKey: cbName || cbFid,
          elId: cbIdAttr,
          checked: Boolean(el.checked),
          required: false
        });
      } else if (isCountryOption && !el.checked) {
        descriptors.push({
          fieldId: cbFid,
          selectorHint: '[data-jp-fid="' + cbFid + '"]',
          label: cbLegend ? (cbLegend.slice(0, 120) + ' -> ' + directLbl) : directLbl,
          ownLabel: directLbl,
          kind: 'checkbox',
          isCountryOption: true,
          cbGroupKey: cbName || cbLegend || cbFid,
          elId: cbIdAttr,
          checked: Boolean(el.checked),
          required: required
        });
      } else if (isConsentCb) {
        uncheckedLegalCount++;
        uncheckedLegalLabels.push((cbFull || lbl || 'Consent checkbox').slice(0, 80));
        descriptors.push({
          fieldId: cbFid,
          selectorHint: '[data-jp-fid="' + cbFid + '"]',
          label: cbFull || lbl || 'Consent checkbox',
          kind: 'checkbox',
          cbGroupKey: cbName || cbFid,
          elId: cbIdAttr,
          checked: Boolean(el.checked),
          required: required
        });
      }
      continue;
    }
    if (type === 'radio') {
      var rGroupName = el.getAttribute('name') || ('radio_' + counter);
      var rFid = 'jp_rad_' + counter++;
      el.setAttribute('data-jp-fid', rFid);
      var rWrap = el.closest('fieldset, .field, .application-question, div[class*="question"]');
      var rGroupLbl = ((rWrap && (rWrap.querySelector('legend, label, .label') || {}).innerText) || lbl || '').replace(/\\s+/g, ' ').trim().slice(0, 220);
      var existingRad = null;
      for (var ri = 0; ri < descriptors.length; ri++) {
        if (descriptors[ri].kind === 'radio' && descriptors[ri].radioName === rGroupName) {
          existingRad = descriptors[ri];
          break;
        }
      }
      var rOptText = lbl || el.value || 'Option';
      if (!existingRad) {
        descriptors.push({
          fieldId: rFid,
          radioName: rGroupName,
          selectorHint: 'input[type="radio"][name="' + rGroupName.replace(/"/g, '\\\\"') + '"]',
          label: rGroupLbl || rOptText,
          kind: 'radio',
          required: required,
          options: [{ value: el.value || rOptText, label: rOptText, selectorHint: '[data-jp-fid="' + rFid + '"]' }]
        });
      } else {
        existingRad.options.push({ value: el.value || rOptText, label: rOptText, selectorHint: '[data-jp-fid="' + rFid + '"]' });
      }
      continue;
    }

    var roleAttr = (el.getAttribute('role') || '').toLowerCase();
    var fid = 'jp_f_' + counter++;
    el.setAttribute('data-jp-fid', fid);

    if (tag === 'select') {
      var opts = [];
      var rawOpts = el.options || [];
      for (var j = 0; j < rawOpts.length && opts.length < 80; j++) {
        if (rawOpts[j].value !== '') {
          opts.push({ value: rawOpts[j].value, label: (rawOpts[j].textContent || rawOpts[j].value).trim() });
        }
      }
      descriptors.push({
        fieldId: fid,
        selectorHint: '[data-jp-fid="' + fid + '"]',
        label: lbl,
        kind: 'select',
        required: required,
        options: opts
      });
    } else if (tag === 'textarea') {
      descriptors.push({
        fieldId: fid,
        selectorHint: '[data-jp-fid="' + fid + '"]',
        label: lbl,
        kind: 'textarea',
        required: required
      });
    } else {
      descriptors.push({
        fieldId: fid,
        selectorHint: '[data-jp-fid="' + fid + '"]',
        label: lbl,
        kind: 'input',
        inputType: type,
        isCombobox: roleAttr === 'combobox' || clsStr.indexOf('select__input') !== -1,
        isMulti: ((el.getAttribute('id') || '').indexOf('[]') !== -1) || Boolean(el.closest('.select__value-container--is-multi')),
        elId: el.getAttribute('id') || '',
        required: required
      });
    }
  }

  var bodyText = ((document.body && document.body.innerText) || '').slice(0, 4500);
  var hasOtp = /(enter\\s+(?:the\\s+)?(?:otp|verification\\s+code|6-digit|one-time\\s+passcode)|verify\\s+your\\s+email\\s+code|security\\s+code)/i.test(bodyText);
  // Only flag REAL interactive CAPTCHAs (never falsely block on Google's passive 256x60 invisible reCAPTCHA v3 badge!)
  var hasCaptcha = false;
  var capNodes = document.querySelectorAll('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"], .g-recaptcha:not([data-size="invisible"]), .h-captcha, .cf-turnstile');
  for (var cn = 0; cn < capNodes.length; cn++) {
    var cEl = capNodes[cn];
    var cr = cEl.getBoundingClientRect();
    var cs = getComputedStyle(cEl);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cr.width === 0 || cr.height === 0) continue;
    var cSrc = (cEl.getAttribute('src') || '').toLowerCase();
    var cTitle = (cEl.getAttribute('title') || '').toLowerCase();
    if (cSrc.indexOf('hcaptcha') !== -1 || cSrc.indexOf('challenges.cloudflare.com') !== -1) { hasCaptcha = true; break; }
    if (cTitle.indexOf('challenge') !== -1 || cSrc.indexOf('bframe') !== -1) {
      if (cr.width > 100 && cr.height > 100) { hasCaptcha = true; break; }
      continue;
    }
    // Interactive "I'm not a robot" box is ~304x78; passive invisible Enterprise badge is ~256x60
    if (cSrc.indexOf('recaptcha') !== -1) {
      if (cr.width >= 290 && cr.height >= 70) { hasCaptcha = true; break; }
      continue;
    }
    hasCaptcha = true;
    break;
  }
  var hasAccessDenied = /access denied/i.test(document.title || '') || /you don't have permission to access/i.test(bodyText);
  var hasClosedText = /(no longer accepting applications|the job you are looking for is no longer open|is no longer open|this job (?:has been |is )?(?:closed|filled|no longer available)|position (?:has been |is )?(?:closed|filled)|job not found)/i.test(bodyText) || /[?&]error=true/i.test(location.href);
  var hasLoginWall = /(sign\\s+in\\s+to\\s+apply|log\\s+in\\s+to\\s+continue|session\\s+expired|create\\s+an\\s+account\\s+to\\s+apply)/i.test(bodyText) && descriptors.length < 3;

  return {
    title: (document.title || '').slice(0, 120),
    url: location.href,
    descriptors: descriptors,
    resumeInputCount: resumeInputCount,
    coverLetterFileCount: coverLetterFileCount,
    hasOtp: hasOtp,
    hasCaptcha: hasCaptcha,
    hasAccessDenied: hasAccessDenied,
    hasClosedText: hasClosedText,
    hasLoginWall: hasLoginWall,
    uncheckedLegalCount: uncheckedLegalCount,
    uncheckedLegalLabels: uncheckedLegalLabels
  };
})()`;

const DETECT_OTP_JS = `(() => {
  var txt = ((document.body && document.body.innerText) || '').slice(0, 4500);
  return /(enter\\s+(?:the\\s+)?(?:otp|verification\\s+code|security\\s+code|8-?character|6-?digit|one-time)|we\\s+(?:have\\s+)?sent\\s+(?:a\\s+)?(?:security|verification)\\s+code|check\\s+your\\s+email\\s+for\\s+(?:a|the)\\s+code)/i.test(txt);
})()`;

async function detectOtpPrompt(page: Page): Promise<boolean> {
  for (const f of page.frames()) {
    const found = await f.evaluate(DETECT_OTP_JS).catch(() => false);
    if (found) return true;
  }
  return false;
}

const DETECT_CONFIRM_JS = `(() => {
  var txt = ((document.body && document.body.innerText) || '').slice(0, 4500);
  var m = txt.match(/thank you for applying|application (?:has been )?(?:submitted|received)|we have received your application|your application is complete/i);
  if (!m) return { confirmed: false, snippet: '', refId: '' };
  var rm = txt.match(/(?:application|reference|confirmation)\\s*(?:id|number|#|ref)[:\\s#-]*([A-Z0-9-]{4,24})/i);
  return {
    confirmed: true,
    snippet: rm ? (m[0] + ' (Ref: ' + rm[1] + ')') : m[0],
    refId: rm ? rm[1] : ''
  };
})()`;

function isGenericSearchRedirect(url: string): boolean {
  try {
    const u = new URL(url);
    const p = u.pathname.toLowerCase();
    return p.endsWith('/search') || p.endsWith('/open-positions') || p.endsWith('/careers') || p === '/jobs';
  } catch {
    return false;
  }
}

async function pickApplicationFrame(page: Page): Promise<Frame> {
  const frames = page.frames();
  for (const f of frames) {
    const u = f.url().toLowerCase();
    if (/greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com/i.test(u)) {
      const count = await f.locator('input, textarea, select').count().catch(() => 0);
      if (count >= 2) return f;
    }
  }
  let best: Frame = page.mainFrame();
  let bestScore = -1;
  for (const f of frames) {
    const score = Number(await f.evaluate(COUNT_VISIBLE_FIELDS_JS).catch(() => 0));
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return best;
}

async function dismissCookieBanners(page: Page): Promise<void> {
  const cookieSelectors = [
    'button:has-text("Accept All")',
    'button:has-text("Accept all cookies")',
    'button:has-text("Accept Cookies")',
    'button:has-text("I Accept")',
    'button#onetrust-accept-btn-handler',
    'button:has-text("Got it")',
  ];
  for (const sel of cookieSelectors) {
    const btn = page.locator(sel).first();
    if ((await btn.count().catch(() => 0)) > 0 && (await btn.isVisible().catch(() => false))) {
      await btn.click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(300);
      break;
    }
  }
}

/**
 * Clicks real "Apply Now" / "Apply for this job" / "Start Application" / "I'm interested"
 * buttons on ANY career portal (main frame OR iframes), dismisses cookie banners,
 * and follows new tabs (`target="_blank"`) cleanly!
 */
async function maybeOpenApplyForm(page: Page): Promise<Page> {
  const checkHasForm = async (p: Page) => {
    const f = await pickApplicationFrame(p);
    const n = await f
      .locator('input#first_name, input[type="file"], input[name*="email" i], input[type="email"], textarea')
      .count()
      .catch(() => 0);
    return n >= 1;
  };

  if (await checkHasForm(page)) return page;
  await dismissCookieBanners(page);

  const applySelectors = [
    'a:has-text("Apply for this job")',
    'button:has-text("Apply for this job")',
    'a:has-text("Apply for this role")',
    'button:has-text("Apply for this role")',
    'a:has-text("Apply Now")',
    'button:has-text("Apply Now")',
    'a:has-text("Apply Online")',
    'button:has-text("Apply Online")',
    'a:has-text("Apply Today")',
    'button:has-text("Apply Today")',
    'a:has-text("Start Application")',
    'button:has-text("Start Application")',
    'button:has-text("I\'m interested")',
    'a:has-text("I\'m interested")',
    '[role="tab"]:has-text("Application")',
    'a[href*="/apply" i]',
    'a[href*="#app" i]',
    'a:has-text("Apply")',
    'button:has-text("Apply")',
  ];

  const targets: Frame[] = [page.mainFrame(), ...page.frames().filter((f) => f !== page.mainFrame())];
  for (const targetFrame of targets) {
    for (const sel of applySelectors) {
      const btn = targetFrame.locator(sel).first();
      if ((await btn.count().catch(() => 0)) === 0) continue;
      const visible = await btn.isVisible().catch(() => false);
      if (!visible) continue;
      const txt = ((await btn.innerText().catch(() => '')) || '').trim();
      if (/apply\s+filters?|apply\s+coupon|applied/i.test(txt)) continue;

      await btn.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
      const ctx = page.context();
      const newPagePromise = ctx.waitForEvent('page', { timeout: 3500 }).catch(() => null);
      await btn.click({ timeout: 4000 }).catch(() => btn.click({ force: true, timeout: 3000 }).catch(() => {}));
      const newTab = await newPagePromise;
      if (newTab) {
        await newTab.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
        await newTab.waitForTimeout(2200);
        return newTab;
      }
      await page.waitForTimeout(2500);
      if (await checkHasForm(page)) return page;
    }
  }
  return page;
}

async function detectConfirmation(page: Page): Promise<{ confirmed: boolean; snippet: string; refId?: string }> {
  for (const f of page.frames()) {
    const res = (await f.evaluate(DETECT_CONFIRM_JS).catch(() => null)) as {
      confirmed: boolean;
      snippet: string;
      refId?: string;
    } | null;
    if (res?.confirmed) return res;
  }
  return { confirmed: false, snippet: '' };
}

const READ_OPEN_COMBO_OPTIONS_JS = `(() => {
  var selectors = [
    '.select__menu .select__option',
    '.select__menu-list [role="option"]',
    '[id*="react-select"][id*="-option-"]',
    '.select__option'
  ];
  for (var s = 0; s < selectors.length; s++) {
    var nodes = document.querySelectorAll(selectors[s]);
    if (nodes && nodes.length > 0) {
      var opts = [];
      for (var i = 0; i < nodes.length && opts.length < 150; i++) {
        var txt = (nodes[i].textContent || '').trim();
        if (txt && !nodes[i].closest('.iti__country-list')) {
          opts.push({ value: txt, label: txt });
        }
      }
      if (opts.length > 0) return opts;
    }
  }
  var listboxes = document.querySelectorAll('[role="listbox"]');
  for (var lb = 0; lb < listboxes.length; lb++) {
    if (listboxes[lb].classList && listboxes[lb].classList.contains('iti__country-list')) continue;
    var r = listboxes[lb].getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    var items = listboxes[lb].querySelectorAll('[role="option"]');
    var res = [];
    for (var k = 0; k < items.length && res.length < 150; k++) {
      var t = (items[k].textContent || '').trim();
      if (t) res.push({ value: t, label: t });
    }
    if (res.length > 0) return res;
  }
  return [];
})()`;

const WORK_DECLARATION_MAP: Array<{
  key: keyof NonNullable<CandidateProfileDoc['workDeclarations']>;
  rx: RegExp;
}> = [
  { key: 'hasEmploymentRestrictions', rx: /\b(employment\s*agreements?|post-?employment\s*restrictions?|non-compete)\b/i },
  {
    key: 'governmentProcurementHistory',
    rx: /\b(procurement|contract\s*award|current\s+(?:or\s+former\s+)?government\s+official|government\s+official\s+in\s+the\s+last)\b/i,
  },
  {
    key: 'requiresVisaSponsorship',
    rx: /\b(require\b[^?]{0,40}\b(?:work\s*permit|visa|sponsor(?:ship)?)|additional\s+right\s+to\s+work\s+support|sponsorship\s+(?:for\s+employment|now\s+or\s+in\s+the\s+future))\b/i,
  },
  {
    key: 'authorizedToWorkInIndia',
    rx: /\b(legal\s+right\s+to\s+work|legally\s+authorized\s+to\s+work|authorized\s+to\s+work\s+in\s+(?:this\s+country|the\s+location|india))\b/i,
  },
];

function getExplicitWorkDeclaration(
  label: string,
  decl?: CandidateProfileDoc['workDeclarations']
): string | null {
  if (!decl) return null;
  for (const entry of WORK_DECLARATION_MAP) {
    if (entry.rx.test(label)) {
      const val = decl[entry.key]?.trim();
      return val === 'Yes' || val === 'No' ? val : null;
    }
  }
  return null;
}

export function resolveDirectBrowserValue(
  d: {
    elId?: string;
    label?: string;
    kind?: string;
    isCombobox?: boolean;
    options?: Array<{ value: string; label: string }>;
  },
  profile: CandidateProfileDoc,
  jobCompany: string
): string | null {
  const nameParts = (profile.fullName || '').trim().split(/\s+/);
  const firstName = nameParts[0] || '';
  const lastName = nameParts.slice(1).join(' ') || '';
  const firstExp = profile.experience?.[0];
  const expStart = parseMonthYear(firstExp?.startDate);
  const expEnd = parseMonthYear(firstExp?.endDate);
  const elId = (d.elId || '').toLowerCase();
  const label = d.label || '';

  if (elId === 'first_name') return firstName;
  if (elId === 'last_name') return lastName;
  if (elId === 'email') return profile.email || '';
  if (elId === 'phone') return profile.phone || '';
  if (elId === 'country') return profile.country || 'India';
  if (elId.startsWith('company-name-')) return firstExp?.company || '';
  if (elId.startsWith('title-')) return firstExp?.role || '';
  if (elId.startsWith('start-date-month-')) return expStart.month || '';
  if (elId.startsWith('start-date-year-')) return expStart.year || '';
  if (elId.startsWith('end-date-month-')) return expEnd.month || '';
  if (elId.startsWith('end-date-year-')) return expEnd.year || '';
  if (elId.startsWith('end-year--')) {
    return profile.education?.graduationYear ? String(profile.education.graduationYear) : '';
  }
  if (elId.startsWith('degree--') || /\b(degree|qualification)\b/i.test(label)) {
    const rawDeg = profile.education?.degree || '';
    if (d.options?.length) {
      const exactDeg = d.options.find((o) => o.label.toLowerCase() === rawDeg.toLowerCase());
      if (exactDeg) return exactDeg.label;
      if (/\b(b\.?tech|b\.?e\.?|bachelor)\b/i.test(rawDeg)) {
        const bach = d.options.find((o) => /\bbachelor/i.test(o.label));
        if (bach) return bach.label;
      }
      if (/\b(m\.?tech|m\.?e\.?|m\.?s\.?|master)\b/i.test(rawDeg)) {
        const mast = d.options.find((o) => /\bmaster/i.test(o.label));
        if (mast) return mast.label;
      }
    }
    return rawDeg;
  }
  if (elId.startsWith('discipline--') || /\b(discipline|major|branch|field\s*of\s*study|specialization)\b/i.test(label)) {
    const rawBranch = profile.education?.branch || '';
    if (d.options?.length) {
      const exactBr = d.options.find((o) => o.label.toLowerCase() === rawBranch.toLowerCase());
      if (exactBr) return exactBr.label;
      if (/\b(cse|computer\s*science|computer\s*eng)/i.test(rawBranch)) {
        const csOpt = d.options.find((o) => /^computer\s*science$/i.test(o.label.trim())) ||
          d.options.find((o) => /\bcomputer\s*science\b/i.test(o.label));
        if (csOpt) return csOpt.label;
      }
      if (/\b(it|information\s*tech)/i.test(rawBranch)) {
        const itOpt = d.options.find((o) => /\binformation\s*(?:systems|technology|studies)\b|\bcomputer\b/i.test(o.label));
        if (itOpt) return itOpt.label;
      }
      const subBr = d.options.find(
        (o) => rawBranch && (o.label.toLowerCase().includes(rawBranch.toLowerCase()) || rawBranch.toLowerCase().includes(o.label.toLowerCase()))
      );
      if (subBr) return subBr.label;
    }
    return rawBranch;
  }
  if (
    /\b(year\s+of\s+graduation|graduation\s*year|grad\s*year|passing\s*year|batch)\b/i.test(label) &&
    profile.education?.graduationYear
  ) {
    return String(profile.education.graduationYear);
  }
  if (/preferred.*name|interview\s*process/i.test(label)) return profile.fullName || '';
  if (
    /\bwhat\s+is\s+your\s+legal\s+name\b/i.test(label) &&
    !/\b(nda|agreement|sign|signature|attest|certify)\b/i.test(label)
  ) {
    return profile.fullName || '';
  }
  if (/\b(country\s+where\s+you\s+currently\s+reside|country\s+of\s+residence)\b/i.test(label)) {
    return profile.country || 'India';
  }
  if (/\bhome\s*address|mailing\s*address|street\s*address\b/i.test(label)) {
    return profile.homeAddress || '';
  }
  if (/\bprimary\s*residence|city\s+and\s+state\b/i.test(label)) {
    return [profile.city, profile.state].filter(Boolean).join(', ');
  }
  if (
    /\bcurrent(?:\s+or\s+previous)?\s*(?:company|employer)\b|\bname\s+of\s+your\s+current(?:\s+or\s+previous)?\s*(?:company|employer)\b/i.test(
      label
    )
  ) {
    return (
      profile.currentCompany ||
      firstExp?.company ||
      (profile.education?.college ? `Student (${profile.education.college})` : 'Student / Fresher')
    );
  }
  if (/\bcurrent(?:\s+or\s+previous)?\s*(?:job\s+)?title\b/i.test(label)) {
    return firstExp?.role || profile.headline || 'Computer Science Student / Fresher';
  }
  if (/\bpast\s*internship\b/i.test(label)) {
    return firstExp
      ? `${firstExp.role} at ${firstExp.company} (${firstExp.startDate || ''}${firstExp.endDate ? ` - ${firstExp.endDate}` : ''})`
      : '';
  }
  if (/^website\*?$/i.test(label.trim()) || /\bwebsite\b/i.test(label)) {
    return profile.portfolioUrl || profile.githubUrl || '';
  }
  if (/\bcodeforces\b/i.test(label) && profile.codingProfiles?.codeforcesRating?.trim()) {
    return profile.codingProfiles.codeforcesRating.trim();
  }
  if (/\bcodechef\b/i.test(label) && profile.codingProfiles?.codechefRating?.trim()) {
    return profile.codingProfiles.codechefRating.trim();
  }
  if (/\bleetcode\b/i.test(label) && profile.codingProfiles?.leetcodeRating?.trim()) {
    return profile.codingProfiles.leetcodeRating.trim();
  }
  if (d.isCombobox || d.kind === 'select') {
    const explicitEeo = getExplicitEeoValue(label, profile.eeoPreferences);
    if (explicitEeo) {
      return d.options?.length ? matchEeoOption(explicitEeo, d.options) || explicitEeo : explicitEeo;
    }
    const explicitDecl = getExplicitWorkDeclaration(label, profile.workDeclarations);
    if (explicitDecl) {
      return d.options?.length
        ? d.options.find((o) => o.label.toLowerCase().startsWith(explicitDecl.toLowerCase()))?.label ||
            explicitDecl
        : explicitDecl;
    }
    if (
      /\b(?:currently\s+or\s+have\s+you\s+)?(?:ever|previously)\s+been\s+employed\s+by\b/i.test(label)
    ) {
      const compLower = jobCompany.toLowerCase().trim();
      const workedHere =
        Boolean(compLower) &&
        ((profile.currentCompany || '').toLowerCase().includes(compLower) ||
          (profile.experience || []).some((e) => (e.company || '').toLowerCase().includes(compLower)));
      if (!workedHere) {
        return d.options?.find((o) => /\b(never|no)\b/i.test(o.label))?.label || 'No';
      }
    }
    if (
      profile.checkboxConsents?.privacyPolicyConsent &&
      /\b(privacy\s+notice|privacy\s+policy|use\s+ai\s+tools)\b/i.test(label) &&
      !/\barbitration\b/i.test(label)
    ) {
      return (
        d.options?.find((o) => /\b(yes|acknowledge|agree|confirm|understand)\b/i.test(o.label))?.label ||
        'Yes'
      );
    }
    if (/\b(heard\s*about|how\s*did\s*you\s*(?:hear|find))\b/i.test(label)) {
      const preferredSources = ['career page', 'company career', 'company website', 'job board', 'linkedin', 'other'];
      for (const ps of preferredSources) {
        const hit = d.options?.find((o) => o.label.toLowerCase().includes(ps));
        if (hit) return hit.label;
      }
    }
  }
  return null;
}

function isCheckboxPreAuthorized(
  label: string,
  elId: string,
  consents?: CandidateProfileDoc['checkboxConsents']
): string | null {
  if (!consents) return null;
  const hay = `${label} ${elId}`.toLowerCase();
  // NEVER pre-authorize penalty/non-compete/bond/arbitration/signature declarations!
  if (/\b(penalty|non-compete|bond|arbitrat|waive|background\s*check|criminal|convict)\b/i.test(hay)) {
    return null;
  }
  if (consents.gdprDemographicConsent && /\b(gdpr|demographic\s+data|demographic\s+survey)\b/i.test(hay)) {
    return 'GDPR / Demographic consent';
  }
  if (consents.confidentialInfoConsent && /\bconfidential\s+information\b/i.test(hay)) {
    return 'Confidential Information acknowledgement';
  }
  if (consents.privacyPolicyConsent && /\b(privacy\s+policy|privacy\s+notice|privacy\s+statement)\b/i.test(hay)) {
    return 'Privacy Policy acknowledgement';
  }
  return null;
}

const STRICT_NON_EEO_COMBO_RX = /(?!)/;

const EEO_FIELD_MAP: Array<{
  key: keyof NonNullable<CandidateProfileDoc['eeoPreferences']>;
  rx: RegExp;
}> = [
  { key: 'hispanicLatino', rx: /\b(hispanic|latino)\b/i },
  { key: 'veteranStatus', rx: /\bveteran\b/i },
  { key: 'disabilityStatus', rx: /\bdisabilit/i },
  { key: 'raceEthnicity', rx: /\b(race|ethnicit)/i },
  { key: 'gender', rx: /\b(gender|sex\b|what\s+do\s+you\s+identify\s+as)\b/i },
];

function getExplicitEeoValue(
  label: string,
  eeo?: CandidateProfileDoc['eeoPreferences']
): string | null {
  if (!eeo) return null;
  for (const entry of EEO_FIELD_MAP) {
    if (entry.rx.test(label)) {
      const val = eeo[entry.key]?.trim();
      return val ? val : null;
    }
  }
  return null;
}

function normOptText(s: string): string {
  return s.toLowerCase().replace(/[-–—_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchEeoOption(desired: string, options: Array<{ value: string; label: string }>): string | null {
  const d = normOptText(desired);
  const isDecline = /\b(decline|prefer not|don'?t wish|do not wish|not to disclose|not to answer|not to self)\b/i.test(d);
  if (isDecline) {
    const declineOpt = options.find((o) =>
      /\b(decline|prefer not|don'?t wish|do not wish|not to disclose|not to answer|not to self)\b/i.test(
        normOptText(o.label)
      )
    );
    if (declineOpt) return declineOpt.label;
  }
  const exact = options.find((o) => normOptText(o.label) === d);
  if (exact) return exact.label;
  const partial = options.find((o) => {
    const ol = normOptText(o.label);
    return ol.includes(d) || d.includes(ol);
  });
  return partial ? partial.label : null;
}

const PRE_SUBMIT_RECHECK_JS = `(() => {
  var missing = [];
  var verified = 0;
  var totalRequired = 0;
  var checkedGroupByName = {};
  var countedGroupMissing = {};
  var allCbs = document.querySelectorAll('input[type="checkbox"]');
  for (var c = 0; c < allCbs.length; c++) {
    var cb = allCbs[c];
    var cbN = cb.getAttribute('name') || '';
    if (cbN && cbN.indexOf('[]') !== -1 && cb.checked) {
      checkedGroupByName[cbN] = true;
    }
  }
  var els = document.querySelectorAll('[data-jp-fid]');
  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    var fid = el.getAttribute('data-jp-fid') || '';
    var tag = el.tagName.toLowerCase();
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    var lbl = (el.getAttribute('aria-label') || el.getAttribute('id') || fid).slice(0, 55);
    var req = el.hasAttribute('required') || el.getAttribute('aria-required') === 'true';

    if (type === 'file') {
      if (el.files && el.files.length > 0) verified++;
      else if (req) missing.push({ fid: fid, label: lbl, kind: 'file' });
      continue;
    }

    if (type === 'checkbox') {
      var gName = el.getAttribute('name') || '';
      if (gName && gName.indexOf('[]') !== -1) {
        if (el.checked) {
          if (req) totalRequired++;
          verified++;
        } else if (req && !checkedGroupByName[gName] && !countedGroupMissing[gName]) {
          countedGroupMissing[gName] = true;
          totalRequired++;
          missing.push({ fid: fid, label: (el.getAttribute('description') || lbl).slice(0, 45), kind: 'checkbox' });
        }
        continue;
      }
      if (req) totalRequired++;
      if (el.checked) verified++;
      else if (req) missing.push({ fid: fid, label: lbl, kind: 'checkbox' });
      continue;
    }

    var ctrl = el.closest('.select__control');
    if (ctrl) {
      var valEl = ctrl.querySelector('.select__single-value, .select__multi-value__label');
      var hasVal = Boolean(valEl && (valEl.textContent || '').trim());
      if (req) totalRequired++;
      if (hasVal) verified++;
      else if (req) missing.push({ fid: fid, label: lbl, kind: 'combobox' });
      continue;
    }

    if (req) totalRequired++;
    var v = (el.value || '').trim();
    if (v.length > 0) verified++;
    else if (req) missing.push({ fid: fid, label: lbl, kind: tag });
  }
  return { verified: verified, totalRequired: totalRequired, missing: missing };
})()`;

const SENSITIVE_COMBO_RX = STRICT_NON_EEO_COMBO_RX;

async function openComboboxControl(frame: Frame, selectorHint: string): Promise<void> {
  const input = frame.locator(selectorHint).first();
  await input.scrollIntoViewIfNeeded({ timeout: 2500 }).catch(() => {});
  // Click the enclosing React-Select `.select__control` so Greenhouse ALWAYS opens its menu cleanly
  const control = input.locator('xpath=ancestor::div[contains(@class,"select__control")][1]');
  if ((await control.count().catch(() => 0)) > 0) {
    await control.click({ timeout: 2500 }).catch(() => input.click({ force: true, timeout: 2500 }));
  } else {
    await input.click({ force: true, timeout: 2500 }).catch(() => {});
  }
  await frame.waitForTimeout(350);
}

/**
 * Harvests real live React-Select / ARIA combobox options BEFORE calling Gemini
 * so AI selects STRICTLY from the employer's actual dropdown menu items!
 */
async function harvestComboboxOptions(
  frame: Frame,
  descriptors: Array<any>,
  eeoPreferences?: CandidateProfileDoc['eeoPreferences'],
  workDeclarations?: CandidateProfileDoc['workDeclarations']
): Promise<void> {
  for (const d of descriptors) {
    if (!d.isCombobox) continue;
    const eid = (d.elId || '').toLowerCase();
    // Skip huge global/async lookup dropdowns here (handled by dedicated keystroke search!)
    if (eid === 'country' || eid === 'candidate-location' || eid.startsWith('school--')) continue;
    if (SENSITIVE_COMBO_RX.test(d.label || '')) continue;
    // Only open voluntary EEO or recurring declaration dropdowns when candidate explicitly configured their own value
    const isEeoField = EEO_FIELD_MAP.some((entry) => entry.rx.test(d.label || ''));
    if (isEeoField && !getExplicitEeoValue(d.label || '', eeoPreferences)) continue;
    const isWorkDeclField = WORK_DECLARATION_MAP.some((entry) => entry.rx.test(d.label || ''));
    if (isWorkDeclField && !getExplicitWorkDeclaration(d.label || '', workDeclarations)) continue;
    try {
      await openComboboxControl(frame, d.selectorHint);
      let opts = (await frame.evaluate(READ_OPEN_COMBO_OPTIONS_JS).catch(() => [])) as Array<{
        value: string;
        label: string;
      }>;
      if (opts.length === 0) {
        // Retry once after waiting for lazy portal render
        await frame.waitForTimeout(450);
        opts = (await frame.evaluate(READ_OPEN_COMBO_OPTIONS_JS).catch(() => [])) as Array<{
          value: string;
          label: string;
        }>;
      }
      if (opts.length > 0) {
        d.options = opts;
      }
      await frame.page().keyboard.press('Escape').catch(() => {});
      await frame.waitForTimeout(150);
    } catch {
      await frame.page().keyboard.press('Escape').catch(() => {});
    }
  }
}

async function readComboboxCommittedValue(frame: Frame, selectorHint: string): Promise<string> {
  try {
    const input = frame.locator(selectorHint).first();
    const ctrl = input.locator('xpath=ancestor::div[contains(@class,"select__control")][1]');
    if ((await ctrl.count().catch(() => 0)) === 0) return '';
    return (
      await ctrl
        .locator('.select__single-value, .select__multi-value__label')
        .allTextContents()
        .catch(() => [])
    )
      .join(', ')
      .trim();
  } catch {
    return '';
  }
}

function parseMonthYear(raw?: string): { month?: string; year?: string } {
  if (!raw) return {};
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const mFound = months.find((m) => new RegExp(`\\b${m.slice(0, 3)}`, 'i').test(raw));
  const yMatch = raw.match(/\b(20\d{2})\b/);
  return { month: mFound, year: yMatch?.[1] };
}

/**
 * Specialized handler for Greenhouse's async location lookup (`#candidate-location`):
 * MUST use keystroke typing (`pressSequentially`) to trigger remote Geo autocomplete!
 */
async function fillAsyncLocationCombobox(
  frame: Frame,
  selectorHint: string,
  profile: CandidateProfileDoc
): Promise<string | null> {
  const queries = [
    [profile.city, profile.state, profile.country].filter(Boolean).join(', '),
    [profile.city, profile.country].filter(Boolean).join(', '),
    profile.city,
  ].filter((q) => q && q.trim().length >= 2);

  for (const q of queries) {
    try {
      await openComboboxControl(frame, selectorHint);
      const input = frame.locator(selectorHint).first();
      await input.fill('').catch(() => {});
      await input.pressSequentially(q, { delay: 65 });
      await frame.waitForTimeout(1200);
      const opt = frame
        .locator('.select__menu .select__option, [id*="react-select"][id*="-option-"], .select__option')
        .first();
      if ((await opt.count().catch(() => 0)) > 0) {
        const txt = ((await opt.innerText().catch(() => '')) || q).trim();
        await opt.click({ timeout: 2500 });
        await frame.waitForTimeout(260);
        const committed = await readComboboxCommittedValue(frame, selectorHint);
        if (committed) {
          await frame.page().keyboard.press('Escape').catch(() => {});
          return committed;
        }
        return txt;
      }
    } catch {
      await frame.page().keyboard.press('Escape').catch(() => {});
    }
  }
  await frame.page().keyboard.press('Escape').catch(() => {});
  return null;
}

/**
 * Specialized handler for Greenhouse's `School*` combobox (`school--0`):
 * Searches keywords from the candidate's real college first via keystrokes,
 * then cleanly selects "Other" if the college isn't in Greenhouse's US/global index.
 */
async function fillSchoolCombobox(
  frame: Frame,
  selectorHint: string,
  college?: string
): Promise<string | null> {
  const terms: string[] = [];
  if (college?.trim()) {
    terms.push(college.trim());
    const cleanWords = college
      .replace(/\b(dr\.?|institute|university|college|of|and|educational|research|engineering|technology)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanWords.length >= 3) terms.push(cleanWords);
  }
  terms.push('Other');

  for (const term of terms) {
    try {
      await openComboboxControl(frame, selectorHint);
      const input = frame.locator(selectorHint).first();
      await input.fill('').catch(() => {});
      await input.pressSequentially(term, { delay: 55 });
      await frame.waitForTimeout(650);
      const menuOpts = frame.locator(
        '.select__menu .select__option, [id*="react-select"][id*="-option-"], .select__option'
      );
      const matchOpt =
        term === 'Other'
          ? menuOpts.filter({ hasText: /^\s*(?:0\s*[-–]\s*)?Other\s*$/i }).first()
          : menuOpts.filter({ hasText: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
      const fallbackOther =
        term === 'Other' && (await matchOpt.count().catch(() => 0)) === 0
          ? menuOpts.filter({ hasText: /\bOther\b/i }).first()
          : matchOpt;
      if ((await fallbackOther.count().catch(() => 0)) > 0) {
        await fallbackOther.click({ timeout: 2500 });
        await frame.waitForTimeout(260);
        const committed = await readComboboxCommittedValue(frame, selectorHint);
        if (committed) {
          await frame.page().keyboard.press('Escape').catch(() => {});
          return committed;
        }
      }
    } catch {
      await frame.page().keyboard.press('Escape').catch(() => {});
    }
  }
  await frame.page().keyboard.press('Escape').catch(() => {});
  return null;
}

/**
 * Selects an exact option inside a React-Select / Greenhouse combobox (single OR multi-select)
 * AND verifies the selection actually committed inside `.select__control`!
 * Uses real keystroke typing (`pressSequentially`) when filtering searchable menus.
 */
async function fillCombobox(frame: Frame, selectorHint: string, value: string): Promise<boolean> {
  const cleanVal = value.trim();
  if (!cleanVal) return false;
  // Treat spaces and hyphens interchangeably ("Decline to self-identify" === "Decline To Self Identify")
  const flexEsc = cleanVal
    .replace(/[-–—_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/ /g, '[\\s\\-–—_]+');

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await openComboboxControl(frame, selectorHint);
      const input = frame.locator(selectorHint).first();

      const menuOpts = frame.locator(
        '.select__menu .select__option, [id*="react-select"][id*="-option-"], .select__option'
      );
      let clicked = false;
      if (attempt === 1 && (await menuOpts.count().catch(() => 0)) > 0) {
        let target = menuOpts.filter({ hasText: new RegExp(`^\\s*${flexEsc}\\s*$`, 'i') }).first();
        if ((await target.count().catch(() => 0)) === 0) {
          target = menuOpts.filter({ hasText: new RegExp(flexEsc, 'i') }).first();
        }
        if ((await target.count().catch(() => 0)) > 0) {
          await target.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
          await target.click({ timeout: 2500 });
          clicked = true;
        }
      }

      if (!clicked) {
        // Keystroke fallback: type via pressSequentially so React-Select async/searchable filters react!
        await input.fill('').catch(() => {});
        await input.pressSequentially(cleanVal.replace(/[-–—_]+/g, ' '), { delay: 45 }).catch(() => {});
        await frame.waitForTimeout(550);
        const filteredOpt = frame
          .locator('.select__menu .select__option, [id*="react-select"][id*="-option-"], .select__option')
          .filter({ hasText: new RegExp(`^\\s*${flexEsc}\\s*$`, 'i') })
          .first();
        if ((await filteredOpt.count().catch(() => 0)) > 0) {
          await filteredOpt.click({ timeout: 2500 });
          clicked = true;
        } else {
          const partialOpt = frame
            .locator('.select__menu .select__option, [id*="react-select"][id*="-option-"], .select__option')
            .filter({ hasText: new RegExp(flexEsc, 'i') })
            .first();
          if ((await partialOpt.count().catch(() => 0)) > 0) {
            await partialOpt.click({ timeout: 2500 });
            clicked = true;
          } else {
            await input.press('ArrowDown').catch(() => {});
            await input.press('Enter').catch(() => {});
            clicked = true;
          }
        }
      }

      await frame.waitForTimeout(260);
      const committed = await readComboboxCommittedValue(frame, selectorHint);
      if (committed.length > 0) {
        // Close menu cleanly for multi-selects so next field isn't occluded
        await frame.page().keyboard.press('Escape').catch(() => {});
        return true;
      }
    } catch {
      await frame.page().keyboard.press('Escape').catch(() => {});
    }
  }
  await frame.page().keyboard.press('Escape').catch(() => {});
  return false;
}

/**
 * Starts a visible (headed) Google Chrome Auto-Apply queue directly from JobPilot AI.
 * Fixed:
 *  - Plain JS string evaluate() (eliminates tsx/esbuild __name ReferenceError).
 *  - Auto-tries direct `job-boards.greenhouse.io/<board>/jobs/<id>` URL for Greenhouse roles.
 *  - Fills exact basic fields, React-Select comboboxes (`country`), live Gemini resume-grounded answers,
 *    attaches decrypted PDF resume + tailored cover letter file!
 *  - Clicks Submit automatically when blocker-free & opted-in.
 *  - When CAPTCHA / OTP / legal checkbox appears, notifies user immediately, waits up to 3 min for
 *    real confirmation in the open tab, then sends completion notification and opens the next job!
 */
export async function startBrowserApplyQueue(
  userId: string,
  options?: { jobId?: string; autoSubmit?: boolean; maxJobs?: number }
): Promise<BrowserApplySession> {
  const existing = sessionsByUser.get(userId);
  if (existing?.running) {
    return existing;
  }

  const exePath = findSystemChromePath();
  if (!exePath) {
    throw new Error('Google Chrome or Microsoft Edge was not found on this computer.');
  }

  const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
  if (!profile) {
    throw new Error('Complete your candidate profile before running Browser Auto-Apply.');
  }

  let apps: ApplicationDoc[] = [];
  if (options?.jobId) {
    const one = await db.findOne<ApplicationDoc>('applications', { userId, jobId: options.jobId });
    if (one) {
      apps = [one];
    } else {
      const job = await db.findById<JobDoc>('jobs', options.jobId);
      if (!job) throw new Error('Job not found.');
      const created = await db.insert<ApplicationDoc>('applications', {
        userId,
        jobId: job._id,
        company: job.company,
        companyDomain: job.companyDomain,
        companyLogo: job.companyLogo,
        jobTitle: job.title,
        location: job.location,
        sourceName: job.sourceName,
        applyUrl: job.applyUrl,
        status: 'pending_review',
        method: 'review_and_apply',
        applicationDate: new Date().toISOString(),
        isDemo: job.isDemo,
        statusHistory: [
          { status: 'pending_review', note: 'Queued for Browser Auto-Apply.', at: new Date().toISOString() },
        ],
      });
      apps = [created];
    }
  } else {
    apps = await db.find<ApplicationDoc>(
      'applications',
      { userId, status: { $in: ['pending_review', 'ready_to_apply'] }, isDemo: false },
      { sort: { matchScore: -1 } }
    );
    // Prioritize direct `job-boards.greenhouse.io` / `jobs.lever.co` / `jobs.ashbyhq.com` URLs first!
    apps.sort((a, b) => {
      const score = (u: string) =>
        /job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.lever\.co|jobs\.ashbyhq\.com/i.test(u)
          ? 2
          : 1;
      return score(b.applyUrl) - score(a.applyUrl) || (b.matchScore || 0) - (a.matchScore || 0);
    });
  }

  const maxJobs = Math.min(20, Math.max(1, options?.maxJobs || 10));
  const targetApps = apps.filter((a) => /^https?:\/\//i.test(a.applyUrl)).slice(0, maxJobs);
  if (targetApps.length === 0) {
    throw new Error('No pending live employer applications found. Click Match & Apply first.');
  }

  const session: BrowserApplySession = {
    running: true,
    stopRequested: false,
    skipRequested: false,
    browserOpen: false,
    autoSubmit: Boolean(options?.autoSubmit),
    startedAt: new Date().toISOString(),
    currentIndex: 0,
    totalJobs: targetApps.length,
    currentStep: `Launching Chrome for ${targetApps.length} job(s)...`,
    logs: [],
    items: targetApps.map((a) => ({
      applicationId: a._id,
      jobId: a.jobId,
      company: a.company,
      title: a.jobTitle,
      applyUrl: a.applyUrl,
      status: 'queued',
      filledCount: 0,
      resumeAttached: false,
      coverLetterAttached: false,
      missingFields: [],
      message: 'Waiting in queue',
    })),
  };
  sessionsByUser.set(userId, session);
  pushLog(
    session,
    `Launching visible Chrome (${path.basename(exePath)}) for ${targetApps.length} job(s). Auto-Submit: ${session.autoSubmit ? 'ON' : 'OFF'}`
  );

  void (async () => {
    let browser: Browser | null = null;
    let keepBrowserOpen = false;
    try {
      browser = await chromium.launch({
        executablePath: exePath,
        headless: false,
        args: ['--start-maximized'],
      });
      activeBrowsersByUser.set(userId, browser);
      session.browserOpen = true;
      const context = await browser.newContext({ viewport: null });

      const rule = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
      const dailyLimit = Math.min(DEFAULT_DAILY_LIMIT, rule?.dailyApplicationLimit ?? DEFAULT_DAILY_LIMIT);
      const dateIst = getIstDateKey();

      for (let i = 0; i < targetApps.length; i++) {
        if (session.stopRequested) {
          pushLog(session, 'Queue stopped by user.');
          break;
        }
        session.skipRequested = false;
        session.currentIndex = i + 1;
        const app = targetApps[i];
        const item = session.items[i];
        const job = await db.findById<JobDoc>('jobs', app.jobId);
        if (!job) {
          item.status = 'skipped';
          item.message = 'Job record no longer exists.';
          continue;
        }
        if (SUCCESSFUL_STATUSES.has(app.status)) {
          item.status = 'skipped';
          item.message = 'Already applied.';
          continue;
        }

        item.status = 'filling';
        session.currentStep = `[${i + 1}/${targetApps.length}] Opening ${app.company} — ${app.jobTitle}`;
        pushLog(session, session.currentStep);

        let page: Page | null = null;
        const tempFiles: string[] = [];

        try {
          page = await context.newPage();
          const sourceDoc = await db.findOne<{ boardIdentifier?: string }>('job_sources', {
            type: job.sourceType,
            name: job.sourceName.replace(/\s*\([^)]+\)\s*$/, '').trim(),
          });
          const candidateUrls = buildCandidateUrls(job, sourceDoc?.boardIdentifier);
          let frame: Frame = page.mainFrame();
          let scan: any = null;

          for (const url of candidateUrls) {
            pushLog(session, `Navigating to ${url}`);
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await page.waitForTimeout(2200);
            const activeTab = await maybeOpenApplyForm(page);
            if (activeTab !== page) {
              pushLog(session, `Switched to new application tab: ${activeTab.url()}`);
              page = activeTab;
            }
            frame = await pickApplicationFrame(page);
            scan = await frame.evaluate(SCAN_FRAME_JS);
            if (scan.hasClosedText) break;
            if (scan.descriptors.length >= 3 || scan.resumeInputCount > 0) break;
          }

          if (!scan) {
            throw new Error('Could not inspect page fields.');
          }

          // Detect closed/redirected search pages cleanly
          if (scan.hasAccessDenied) {
            item.status = 'paused_review';
            item.message = `${app.company} blocked automated navigation (Access Denied). Open manually in your normal Chrome tab.`;
            pushLog(session, `⚠ ${app.company}: Access Denied (WAF). Moving to next job.`);
            await page.close().catch(() => {});
            page = null;
            continue;
          }

          if (
            scan.hasClosedText ||
            (isGenericSearchRedirect(page.url()) && scan.resumeInputCount === 0)
          ) {
            item.status = 'closed_listing';
            item.message = 'Job listing is closed on employer board — marked expired and skipped.';
            pushLog(session, `⏭ ${app.company}: Listing closed/expired → marking closed & opening next.`);
            await Promise.all([
              db.updateOne('jobs', { _id: job._id }, { status: 'expired' }),
              db.updateOne('applications', { _id: app._id }, {
                status: 'withdrawn',
                workflowState: 'rejected',
                pendingAction: 'none',
                needsReviewReason: 'Closed on employer career portal (auto-detected).',
              }),
            ]);
            await page.close().catch(() => {});
            page = null;
            continue;
          }

          if (scan.hasLoginWall) {
            item.status = 'paused_login';
            item.message = 'Sign-in required — Chrome tab left open for you.';
            keepBrowserOpen = true;
            await recordPause(userId, app, 'session_expired', item.message, []);
            pushLog(session, `⏸ ${app.company}: Login required.`);
            continue;
          }

          if (scan.hasOtp) {
            item.status = 'paused_otp';
            item.message = 'OTP verification required — enter code in Chrome tab.';
            keepBrowserOpen = true;
            await recordPause(userId, app, 'otp_required', item.message, []);
            pushLog(session, `⏸ ${app.company}: OTP required.`);
            continue;
          }

          // Prepare decrypted verified resume PDF/DOCX + tailored cover letter text file
          const resumePick = await selectBestResumeForJob(userId, job);
          let tempResumePath: string | null = null;
          if (resumePick) {
            const check = await verifyResumeBufferForSubmission(userId, resumePick.resume);
            if (check.valid && check.buffer) {
              const safeName = resumePick.resume.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
              tempResumePath = path.join(os.tmpdir(), `jp-${randomBytes(6).toString('hex')}-${safeName}`);
              fs.writeFileSync(tempResumePath, check.buffer);
              tempFiles.push(tempResumePath);
            }
          }

          let coverLetterText = app.coverLetter || '';
          let tempCoverPath: string | null = null;
          if (scan.coverLetterFileCount > 0) {
            if (!coverLetterText.trim()) {
              const gen = await generateApplicationAnswer({
                profile,
                job,
                fieldType: 'cover_letter',
                question: `Cover letter for ${job.title} at ${job.company}`,
              });
              coverLetterText = gen.answer;
            }
            if (coverLetterText.trim()) {
              tempCoverPath = path.join(
                os.tmpdir(),
                `jp-${randomBytes(6).toString('hex')}-${(profile.fullName || 'Candidate').replace(/[^a-zA-Z0-9]/g, '_')}_Cover_Letter.txt`
              );
              fs.writeFileSync(tempCoverPath, coverLetterText, 'utf8');
              tempFiles.push(tempCoverPath);
            }
          }

          // Harvest REAL dropdown options from every non-sensitive React-Select combobox BEFORE calling Gemini
          await harvestComboboxOptions(frame, scan.descriptors, profile.eeoPreferences, profile.workDeclarations);

          // Call Live Gemini + verified resume text mapper
          pushLog(
            session,
            `${app.company}: Mapping ${scan.descriptors.length} field(s) (with live dropdown options) via Gemini + exact resume...`
          );
          const mapped = await mapFormFieldsWithAi({
            profile,
            job,
            coverLetter: coverLetterText,
            fields: scan.descriptors.map((d: any) => ({
              fieldId: d.fieldId,
              label: d.label,
              kind: d.options?.length > 0 && d.isCombobox ? 'select' : d.kind,
              inputType: d.inputType,
              required: d.required,
              options: d.options,
            })),
          });
          const byId = new Map(mapped.mappings.map((m) => [m.fieldId, m]));

          let filledCount = 0;
          let resumeAttached = false;
          let coverLetterAttached = false;
          const missingFields: string[] = [];
          const remainingUncheckedLabels: string[] = [];

          for (const d of scan.descriptors) {
            const loc = frame.locator(d.selectorHint).first();
            if ((await loc.count().catch(() => 0)) === 0) continue;

            if (d.kind === 'checkbox') {
              if (d.isCurrentRoleCb) {
                const firstExpCheck = profile.experience?.[0];
                const isCurr = Boolean(
                  firstExpCheck &&
                    (firstExpCheck.current || !firstExpCheck.endDate || /present|current/i.test(firstExpCheck.endDate || ''))
                );
                if (isCurr) {
                  await loc.check({ timeout: 2500 }).catch(() => {});
                  filledCount += 1;
                  pushLog(session, '☑ Checked "Current role" for active position');
                }
                continue;
              }
              if (d.isCountryOption) {
                const targetCountry = (profile.country || 'India').trim().toLowerCase();
                const ownLower = String(d.ownLabel || '').trim().toLowerCase();
                if (ownLower && (ownLower === targetCountry || ownLower.includes(targetCountry))) {
                  try {
                    await loc.check({ timeout: 2500 });
                    filledCount += 1;
                    pushLog(session, `☑ Selected work country checkbox "${d.ownLabel}"`);
                  } catch {
                    missingFields.push(String(d.label || 'Country selection').slice(0, 55));
                  }
                }
                continue;
              }
              const authReason = isCheckboxPreAuthorized(d.label || '', d.elId || '', profile.checkboxConsents);
              if (authReason) {
                try {
                  await loc.check({ timeout: 2500 });
                  filledCount += 1;
                  pushLog(session, `☑ Checked "${d.label.slice(0, 52)}" (pre-authorized: ${authReason})`);
                } catch {
                  remainingUncheckedLabels.push(String(d.label || 'Consent checkbox').slice(0, 70));
                }
              } else {
                remainingUncheckedLabels.push(String(d.label || 'Consent checkbox').slice(0, 70));
              }
              continue;
            }

            if (d.kind === 'file') {
              if (d.isCoverLetter && tempCoverPath) {
                try {
                  await loc.setInputFiles(tempCoverPath, { timeout: 5000 });
                  coverLetterAttached = true;
                  filledCount += 1;
                } catch {
                  // optional cover letter failure is non-blocking
                }
              } else if (!d.isCoverLetter && tempResumePath) {
                try {
                  await loc.setInputFiles(tempResumePath, { timeout: 5000 });
                  resumeAttached = true;
                  filledCount += 1;
                } catch {
                  missingFields.push('Resume upload');
                }
              } else if (!d.isCoverLetter && d.required) {
                missingFields.push('Resume upload');
              }
              continue;
            }

            // Direct exact fallback for standard ATS IDs (including Education + Experience repeaters!)
            // + explicit candidate-configured EEO, Work Declarations, and Privacy Notice preferences
            const elId = (d.elId || '').toLowerCase();

            if (elId === 'candidate-location') {
              const pickedLoc = await fillAsyncLocationCombobox(frame, d.selectorHint, profile);
              if (pickedLoc) {
                filledCount += 1;
                pushLog(session, `▾ Location selected: "${pickedLoc}"`);
              } else if (d.required) {
                missingFields.push('Location (City)*');
              }
              continue;
            } else if (elId.startsWith('school--')) {
              const pickedSchool = await fillSchoolCombobox(frame, d.selectorHint, profile.education?.college || profile.education?.university);
              if (pickedSchool) {
                filledCount += 1;
                pushLog(session, `▾ School selected: "${pickedSchool}"`);
              } else if (d.required) {
                missingFields.push('School*');
              }
              continue;
            } else if (d.kind === 'radio') {
              const mRadio = byId.get(d.fieldId);
              const pickLabel = mRadio && !mRadio.skip ? mRadio.value || mRadio.optionValue : '';
              if (pickLabel && Array.isArray(d.options)) {
                const targetOpt =
                  d.options.find((o: any) => o.label.toLowerCase() === pickLabel.toLowerCase()) ||
                  d.options.find((o: any) => o.label.toLowerCase().includes(pickLabel.toLowerCase()));
                if (targetOpt?.selectorHint) {
                  await frame.locator(targetOpt.selectorHint).first().check({ timeout: 2500 }).catch(() => {});
                  filledCount += 1;
                  pushLog(session, `◉ Selected radio "${targetOpt.label}" for "${String(d.label).slice(0, 40)}"`);
                }
              } else if (d.required) {
                missingFields.push(String(d.label || 'Radio choice').slice(0, 55));
              }
              continue;
            }

            const directVal = resolveDirectBrowserValue(d, profile, app.company);
            const m = byId.get(d.fieldId);
            const finalValue = directVal || (!m?.skip ? String(m?.value || '') : '');

            if (!finalValue.trim()) {
              if (d.required) {
                missingFields.push(String(d.label || 'Required field').slice(0, 55));
                if (d.isCombobox || d.kind === 'select') {
                  pushLog(session, `🔒 Skipped dropdown "${String(d.label || '').slice(0, 42)}": ${m?.reason || 'needs your input'}`);
                }
              }
              continue;
            }

            try {
              if (d.isCombobox) {
                const pickText = m?.optionValue || finalValue;
                const ok = await fillCombobox(frame, d.selectorHint, pickText);
                if (ok) {
                  filledCount += 1;
                  pushLog(session, `▾ Selected "${pickText}" for "${String(d.label || d.elId).slice(0, 40)}"`);
                } else if (d.required) {
                  missingFields.push(String(d.label || 'Dropdown').slice(0, 55));
                  pushLog(session, `⚠ Could not commit "${pickText}" on "${String(d.label || d.elId).slice(0, 40)}"`);
                }
              } else if (d.kind === 'select' && m?.optionValue) {
                await loc.selectOption(m.optionValue, { timeout: 3000 });
                filledCount += 1;
                pushLog(session, `▾ Selected "${m.value || m.optionValue}" for "${String(d.label || '').slice(0, 40)}"`);
              } else if (d.kind === 'input' || d.kind === 'textarea') {
                await loc.fill(finalValue, { timeout: 3000 });
                filledCount += 1;
              }
            } catch {
              if (d.required) missingFields.push(String(d.label || 'Required field').slice(0, 55));
            }
          }

          // PRE-SUBMIT RE-CHECK & TARGETED REPAIR PASS
          // Verifies every filled field & React-Select dropdown actually committed (re-fills any wiped field once!).
          const recheck1 = (await frame.evaluate(PRE_SUBMIT_RECHECK_JS).catch(() => ({
            verified: filledCount,
            totalRequired: filledCount,
            missing: [],
          }))) as { verified: number; totalRequired: number; missing: Array<{ fid: string; label: string; kind: string }> };

          if (recheck1.missing.length > 0) {
            pushLog(session, `🔄 Re-check found ${recheck1.missing.length} empty required field(s) — attempting 1 repair pass...`);
            for (const miss of recheck1.missing) {
              const desc = scan.descriptors.find((x: any) => x.fieldId === miss.fid);
              if (!desc) continue;
              if (desc.elId === 'candidate-location') {
                await fillAsyncLocationCombobox(frame, desc.selectorHint, profile).catch(() => {});
                continue;
              }
              if ((desc.elId || '').startsWith('school--')) {
                await fillSchoolCombobox(frame, desc.selectorHint, profile.education?.college || profile.education?.university).catch(() => {});
                continue;
              }
              const mappedItem = byId.get(desc.fieldId);
              const repairVal =
                resolveDirectBrowserValue(desc, profile, app.company) ||
                (!mappedItem?.skip ? mappedItem?.optionValue || mappedItem?.value : null);
              if (!repairVal) continue;
              try {
                if (desc.isCombobox) {
                  await fillCombobox(frame, desc.selectorHint, String(repairVal));
                } else if (desc.kind === 'input' || desc.kind === 'textarea') {
                  await frame.locator(desc.selectorHint).first().fill(String(repairVal), { timeout: 2500 });
                }
              } catch {
                // ignore repair miss
              }
            }
          }

          const recheckFinal = (await frame.evaluate(PRE_SUBMIT_RECHECK_JS).catch(() => recheck1)) as {
            verified: number;
            totalRequired: number;
            missing: Array<{ fid: string; label: string; kind: string }>;
          };
          const descriptorLabelByFid = new Map<string, string>(
            scan.descriptors.map((x: any) => [String(x.fieldId), String(x.label || x.fieldId || '').trim().slice(0, 55)])
          );
          const verifiedMissing = recheckFinal.missing.map(
            (x) => descriptorLabelByFid.get(x.fid) || String(x.label || '').trim()
          );
          const mergedMissing = Array.from(new Set([...missingFields, ...verifiedMissing].filter(Boolean)));
          const dedupedMissing = mergedMissing.filter(
            (x, idx, arr) =>
              !arr.some(
                (y, j) =>
                  j !== idx &&
                  y.length >= x.length &&
                  y.toLowerCase().startsWith(x.toLowerCase()) &&
                  (y.length > x.length || j < idx)
              )
          );
          pushLog(
            session,
            `✓ Pre-submit re-check: ${recheckFinal.verified} field(s) verified${resumeAttached ? ' + PDF attached' : ''}${dedupedMissing.length ? ` · ${dedupedMissing.length} still empty` : ' · 100% ready!'}`
          );

          item.filledCount = Math.max(filledCount, recheckFinal.verified);
          item.resumeAttached = resumeAttached;
          item.coverLetterAttached = coverLetterAttached;
          item.missingFields = dedupedMissing;

          if (remainingUncheckedLabels.length > 0) {
            pushLog(
              session,
              `☐ Manual checkbox(es) left for your click: ${remainingUncheckedLabels.slice(0, 3).map((x) => `"${x}"`).join(', ')}`
            );
          }

          const hasBlocker =
            scan.hasCaptcha ||
            remainingUncheckedLabels.length > 0 ||
            item.missingFields.length > 0 ||
            (scan.resumeInputCount > 0 && !resumeAttached);

          if (!hasBlocker && session.autoSubmit) {
            const submitBtn = frame
              .locator(
                'button[type="submit"], input[type="submit"], button:has-text("Submit application"), button:has-text("Submit Application"), button:has-text("Submit")'
              )
              .first();

            if ((await submitBtn.count().catch(() => 0)) > 0) {
              const lockOut = await withSubmissionLock(userId, job._id, async () => {
                const resv = await reserveDailySlot(userId, dailyLimit, dateIst);
                if (!resv.allowed) return { status: 'quota' as const };
                try {
                  await submitBtn.click({ timeout: 5000 });
                  await page!.waitForTimeout(5500);
                  const confirm = await detectConfirmation(page!);
                  if (confirm.confirmed) {
                    await commitDailySlot(userId, 'succeeded', dateIst);
                    const confId = confirm.refId
                      ? `WEB-${confirm.refId}`
                      : `WEB-${Date.now().toString(36).toUpperCase()}`;
                    await markConfirmedApplied(userId, app, confId, confirm.snippet, page!.url(), resumeAttached);
                    return { status: 'applied' as const, confId, snippet: confirm.snippet };
                  }
                  await commitDailySlot(userId, 'released', dateIst);
                  return { status: 'unconfirmed' as const };
                } catch (err) {
                  await commitDailySlot(userId, 'released', dateIst);
                  return { status: 'err' as const, err: String(err) };
                }
              });

              if (lockOut.acquired && lockOut.value.status === 'applied') {
                item.status = 'applied';
                item.confirmationId = lockOut.value.confId;
                item.message = `CONFIRMED! ${lockOut.value.snippet}`;
                pushLog(session, `✅ ${app.company}: CONFIRMED (${lockOut.value.confId})! Opening next job...`);
                await page.close().catch(() => {});
                page = null;
                continue;
              }
            }
          }

          // Otherwise: human blocker (e.g. post-Submit email security code, CAPTCHA, or review mode).
          // STRICT ONE-AT-A-TIME: Holds position until THIS application is confirmed Applied,
          // the tab is closed, or you click Skip → Next / Stop Run (no 3-min tab pileup!).
          let postSubmitOtp = false;
          if (!hasBlocker && session.autoSubmit && page && !page.isClosed()) {
            postSubmitOtp = await detectOtpPrompt(page);
          }

          const pauseReason: PendingActionType = postSubmitOtp
            ? 'otp_required'
            : scan.hasCaptcha
            ? 'captcha_required'
            : remainingUncheckedLabels.length > 0
            ? 'legal_declaration'
            : 'manual_review';
          const statusCode: BrowserJobRunItem['status'] = postSubmitOtp
            ? 'paused_otp'
            : scan.hasCaptcha
            ? 'paused_captcha'
            : remainingUncheckedLabels.length > 0
            ? 'paused_legal'
            : session.autoSubmit
            ? 'paused_review'
            : 'ready_open';

          item.status = statusCode;
          item.message = postSubmitOtp
            ? `Filled ${filledCount} fields + clicked Submit! Employer emailed a security code — click Open Gmail, paste it in Chrome, and I'll confirm & move to the next job.`
            : scan.hasCaptcha
            ? `Filled ${filledCount} fields${resumeAttached ? ' + PDF' : ''}. Complete CAPTCHA & click Submit in Chrome — waiting until completed before opening next job.`
            : item.missingFields.length > 0
            ? `Filled ${filledCount} fields${resumeAttached ? ' + PDF' : ''}. Complete: ${item.missingFields.slice(0, 3).join(', ')} — waiting before opening next job.`
            : `Filled ${filledCount} fields${resumeAttached ? ' + PDF' : ''}. Click Submit in Chrome — waiting until completed before opening next job.`;
          keepBrowserOpen = true;

          await recordPause(userId, app, pauseReason, item.message, item.missingFields);
          pushLog(session, `⏸ ${app.company}: ${item.message}`);

          // Strictly wait for THIS job to finish (confirmation, tab close, Skip → Next, or Stop Run)
          let confirmedInWait = false;
          while (!session.stopRequested && !session.skipRequested && page && !page.isClosed()) {
            await page.waitForTimeout(2000);
            const c = await detectConfirmation(page);
            if (c.confirmed) {
              const resv = await reserveDailySlot(userId, dailyLimit, dateIst);
              if (resv.allowed) await commitDailySlot(userId, 'succeeded', dateIst);
              const confId = c.refId ? `WEB-${c.refId}` : `WEB-${Date.now().toString(36).toUpperCase()}`;
              await markConfirmedApplied(userId, app, confId, c.snippet, page.url(), resumeAttached);
              item.status = 'applied';
              item.confirmationId = confId;
              item.message = `CONFIRMED! ${c.snippet}`;
              pushLog(session, `✅ ${app.company}: CONFIRMED (${confId})! Opening next job...`);
              await page.close().catch(() => {});
              page = null;
              confirmedInWait = true;
              break;
            }
            if (!postSubmitOtp && item.status !== 'paused_otp') {
              const otpNow = await detectOtpPrompt(page);
              if (otpNow) {
                postSubmitOtp = true;
                item.status = 'paused_otp';
                item.message = 'Employer emailed a security code — click Open Gmail, paste it in Chrome, and I will continue automatically once confirmed.';
                await recordPause(userId, app, 'otp_required', item.message, []);
                pushLog(session, `🔐 ${app.company}: Email security code requested — enter it in Chrome (never read automatically).`);
              }
            }
          }

          if (!confirmedInWait && page && !page.isClosed()) {
            pushLog(session, `⏭ Moving past ${app.company} (tab left open for you).`);
          }
        } catch (err) {
          item.status = 'failed';
          item.message = err instanceof Error ? err.message : String(err);
          pushLog(session, `✗ ${app.company}: ${item.message}`);
          if (page && !page.isClosed()) keepBrowserOpen = true;
        } finally {
          for (const f of tempFiles) {
            if (fs.existsSync(f)) {
              try {
                fs.unlinkSync(f);
              } catch {
                // ignore cleanup warning
              }
            }
          }
        }
      }

      await recordAudit({
        userId,
        actorRole: 'candidate',
        action: 'BROWSER_APPLY_QUEUE_FINISHED',
        resource: 'applications',
        metadata: {
          autoSubmit: session.autoSubmit,
          total: session.totalJobs,
          applied: session.items.filter((x) => x.status === 'applied').length,
          closed: session.items.filter((x) => x.status === 'closed_listing').length,
          paused: session.items.filter((x) => x.status.startsWith('paused_') || x.status === 'ready_open').length,
          failed: session.items.filter((x) => x.status === 'failed').length,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('Browser auto-apply runner failed', { err: msg });
      pushLog(session, `Fatal error: ${msg}`);
    } finally {
      session.running = false;
      session.finishedAt = new Date().toISOString();
      session.currentStep = keepBrowserOpen
        ? 'Finished — Chrome kept open for tabs needing your click.'
        : 'Finished cleanly.';
      if (!keepBrowserOpen && browser) {
        await browser.close().catch(() => {});
        activeBrowsersByUser.delete(userId);
        session.browserOpen = false;
      }
    }
  })();

  return session;
}

async function markConfirmedApplied(
  userId: string,
  app: ApplicationDoc,
  confId: string,
  snippet: string,
  url: string,
  resumeAttached: boolean
) {
  const now = new Date().toISOString();
  await db.updateOne<ApplicationDoc>('applications', { _id: app._id }, {
    status: 'applied',
    workflowState: 'applied',
    pendingAction: 'none',
    method: 'browser_extension',
    confirmationId: confId,
    submittedAt: now,
    resumeAttachVerified: resumeAttached,
    evidence: {
      channel: 'playwright_chrome',
      url,
      snippet,
      verifiedAt: now,
    },
    statusHistory: [
      ...(app.statusHistory || []),
      { status: 'applied', note: `Confirmed on employer page: ${snippet}`, at: now },
    ],
  });
  await emitSmartNotification({
    userId,
    type: 'application_update',
    title: `Applied: ${app.company} — ${app.jobTitle}`,
    message: `Confirmed on employer site (${confId}). Opening next job!`,
    link: '/applications',
    applicationId: app._id,
    applicationStatus: 'applied',
    dedupeKey: `playwright-applied::${app._id}`,
  });
}

async function recordPause(
  userId: string,
  app: ApplicationDoc,
  pendingAction: PendingActionType,
  detail: string,
  missingFields: string[]
) {
  await pauseApplicationForHumanAction({
    userId,
    application: app,
    pendingAction,
    detail,
    savedFormState: {
      currentStep: pendingAction,
      missingFields,
      savedAt: new Date().toISOString(),
    },
  });
}
