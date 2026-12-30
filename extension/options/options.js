/**
 * NextWrite Options page controller (Milestone 2).
 *
 * Security notes:
 * - Stored API keys are never pre-filled into the DOM input.
 * - API keys are never logged to the console.
 * - Sensitive input values are cleared and re-masked on save, clear, and pagehide.
 * - No OpenRouter API requests are made in this milestone.
 */

import { APP_VERSION, DEFAULT_TONE } from '../shared/constants.js';
import {
  TONE_OPTIONS,
  validateSettingsForm,
  validateTone,
} from '../shared/settings.js';
import {
  clearApiKey,
  getSettings,
  saveSettings,
} from '../shared/storage.js';

const elements = {
  version: document.getElementById('version'),
  banner: document.getElementById('status-banner'),
  form: document.getElementById('settings-form'),
  apiKeyInput: document.getElementById('api-key-input'),
  apiKeyStatus: document.getElementById('api-key-status'),
  apiKeyError: document.getElementById('api-key-error'),
  toggleKeyVisibility: document.getElementById('toggle-key-visibility'),
  clearKeyBtn: document.getElementById('clear-key-btn'),
  clearConfirm: document.getElementById('clear-confirm'),
  cancelClearBtn: document.getElementById('cancel-clear-btn'),
  confirmClearBtn: document.getElementById('confirm-clear-btn'),
  modelInput: document.getElementById('model-id-input'),
  modelStatus: document.getElementById('model-status'),
  modelError: document.getElementById('model-id-error'),
  toneSelect: document.getElementById('default-tone-select'),
  tonePills: document.getElementById('tone-pills'),
  toneError: document.getElementById('default-tone-error'),
  saveBtn: document.getElementById('save-btn'),
};

let tonePillButtons = [];

function syncTonePills(selectedValue) {
  for (const btn of tonePillButtons) {
    btn.setAttribute('aria-pressed', btn.dataset.tone === selectedValue ? 'true' : 'false');
  }
}

let navIndicatorInitialized = false;

function updateNavIndicator(activeLink, instant = false) {
  const indicator = document.getElementById('nav-indicator');
  if (!indicator || !activeLink || activeLink.offsetWidth === 0) {
    return;
  }
  const shouldSnap = instant || !navIndicatorInitialized;
  if (shouldSnap) {
    indicator.style.transition = 'none';
  }
  indicator.style.width = `${activeLink.offsetWidth}px`;
  indicator.style.transform = `translateX(${activeLink.offsetLeft - 3}px)`;
  indicator.classList.add('is-ready');
  if (shouldSnap) {
    void indicator.offsetWidth;
    indicator.style.transition = '';
    navIndicatorInitialized = true;
  }
}

let hasStoredApiKey = false;
let isBusy = false;

/**
 * Show a status or error banner using textContent only.
 * @param {'success' | 'error'} kind
 * @param {string} message
 */
function showBanner(kind, message) {
  elements.banner.textContent = message;
  elements.banner.className = `banner banner-${kind}`;
  elements.banner.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  elements.banner.hidden = false;
}

function hideBanner() {
  elements.banner.hidden = true;
  elements.banner.textContent = '';
  elements.banner.className = 'banner';
}

/**
 * Update inline validation error state for a field.
 * @param {HTMLInputElement | HTMLSelectElement} input
 * @param {HTMLElement} errorEl
 * @param {string} [message]
 */
function setFieldError(input, errorEl, message = '') {
  if (message) {
    input.setAttribute('aria-invalid', 'true');
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    input.removeAttribute('aria-invalid');
    errorEl.textContent = '';
    errorEl.hidden = true;
  }
}

function clearAllFieldErrors() {
  setFieldError(elements.apiKeyInput, elements.apiKeyError);
  setFieldError(elements.modelInput, elements.modelError);
  setFieldError(elements.toneSelect, elements.toneError);
}

/**
 * Reset API key visibility back to masked password mode.
 */
function maskApiKeyInput() {
  elements.apiKeyInput.type = 'password';
  elements.toggleKeyVisibility.textContent = 'Show';
  elements.toggleKeyVisibility.setAttribute('aria-label', 'Show API key');
  elements.toggleKeyVisibility.setAttribute('aria-pressed', 'false');
}

/**
 * Clear the in-memory DOM API key value and re-mask the field.
 */
function wipeApiKeyInput() {
  elements.apiKeyInput.value = '';
  maskApiKeyInput();
}

function updateApiKeyStatusUI(configured) {
  hasStoredApiKey = configured;
  elements.apiKeyStatus.textContent = configured ? 'Configured' : 'Not configured';
  elements.apiKeyStatus.className = configured
    ? 'status-pill status-pill-active'
    : 'status-pill';
  elements.clearKeyBtn.disabled = !configured || isBusy;
  if (!configured) {
    closeClearConfirmation();
  }
}

function updateModelStatusUI(modelId) {
  const configured = typeof modelId === 'string' && modelId.trim().length > 0;
  elements.modelStatus.textContent = configured ? 'Configured' : 'Not set';
  elements.modelStatus.className = configured
    ? 'status-pill status-pill-active'
    : 'status-pill';
}

function setBusy(busy) {
  isBusy = busy;
  elements.saveBtn.disabled = busy;
  elements.confirmClearBtn.disabled = busy;
  elements.cancelClearBtn.disabled = busy;
  elements.clearKeyBtn.disabled = busy || !hasStoredApiKey;
}

function openClearConfirmation() {
  if (!hasStoredApiKey || isBusy) {
    return;
  }
  elements.clearConfirm.hidden = false;
  elements.cancelClearBtn.focus();
}

function closeClearConfirmation(restoreFocus = false) {
  const wasOpen = !elements.clearConfirm.hidden;
  elements.clearConfirm.hidden = true;
  if (wasOpen && restoreFocus && !elements.clearKeyBtn.disabled) {
    elements.clearKeyBtn.focus();
  }
}

function populateToneOptions() {
  const fragment = document.createDocumentFragment();
  for (const tone of TONE_OPTIONS) {
    const option = document.createElement('option');
    option.value = tone.value;
    option.textContent = tone.label;
    fragment.appendChild(option);
  }
  elements.toneSelect.appendChild(fragment);

  if (elements.tonePills) {
    const pillFragment = document.createDocumentFragment();
    tonePillButtons = [];
    for (const tone of TONE_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tone-pill';
      btn.dataset.tone = tone.value;
      btn.textContent = tone.label;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        elements.toneSelect.value = tone.value;
        syncTonePills(tone.value);
        setFieldError(elements.toneSelect, elements.toneError);
      });
      tonePillButtons.push(btn);
      pillFragment.appendChild(btn);
    }
    elements.tonePills.appendChild(pillFragment);
    elements.toneSelect.classList.add('is-enhanced');
  }
}

async function loadSettings() {
  try {
    const settings = await getSettings();
    const toneCheck = validateTone(settings.defaultTone);

    // Never populate the stored API key into the DOM input.
    wipeApiKeyInput();
    updateApiKeyStatusUI(settings.apiKey.length > 0);

    elements.modelInput.value = settings.modelId;
    updateModelStatusUI(settings.modelId);

    elements.toneSelect.value = toneCheck.ok ? toneCheck.value : DEFAULT_TONE;
    syncTonePills(elements.toneSelect.value);
  } catch {
    showBanner('error', 'Failed to load settings from local storage.');
  }
}

async function handleSave(event) {
  event.preventDefault();
  if (isBusy) {
    return;
  }

  hideBanner();
  clearAllFieldErrors();

  const validation = validateSettingsForm({
    apiKey: elements.apiKeyInput.value,
    modelId: elements.modelInput.value,
    defaultTone: elements.toneSelect.value,
  });

  if (!validation.ok) {
    if (validation.errors.apiKey) {
      setFieldError(elements.apiKeyInput, elements.apiKeyError, validation.errors.apiKey);
    }
    if (validation.errors.modelId) {
      setFieldError(elements.modelInput, elements.modelError, validation.errors.modelId);
    }
    if (validation.errors.defaultTone) {
      setFieldError(elements.toneSelect, elements.toneError, validation.errors.defaultTone);
    }
    showBanner('error', 'Please fix the highlighted fields before saving.');
    return;
  }

  setBusy(true);
  try {
    await saveSettings(validation.updates);

    const apiKeyUpdated = Object.prototype.hasOwnProperty.call(validation.updates, 'apiKey');
    if (apiKeyUpdated) {
      wipeApiKeyInput();
      updateApiKeyStatusUI(true);
    }

    const savedModel = validation.updates.modelId ?? '';
    elements.modelInput.value = savedModel;
    updateModelStatusUI(savedModel);

    elements.toneSelect.value = validation.updates.defaultTone ?? DEFAULT_TONE;
    syncTonePills(elements.toneSelect.value);

    if (apiKeyUpdated) {
      showBanner('success', 'Settings saved to local storage. API key updated and cleared from input.');
    } else {
      showBanner('success', 'Settings saved to local storage.');
    }
  } catch {
    showBanner('error', 'Failed to save settings to local storage.');
  } finally {
    setBusy(false);
  }
}

async function handleConfirmClearKey() {
  if (isBusy) {
    return;
  }

  hideBanner();
  setFieldError(elements.apiKeyInput, elements.apiKeyError);
  setBusy(true);

  try {
    await clearApiKey();
    wipeApiKeyInput();
    closeClearConfirmation(false);
    updateApiKeyStatusUI(false);
    showBanner('success', 'API key removed from local storage.');
  } catch {
    showBanner('error', 'Failed to clear API key from local storage.');
  } finally {
    setBusy(false);
  }
}

function handleToggleKeyVisibility() {
  const isMasked = elements.apiKeyInput.type === 'password';
  if (isMasked) {
    elements.apiKeyInput.type = 'text';
    elements.toggleKeyVisibility.textContent = 'Hide';
    elements.toggleKeyVisibility.setAttribute('aria-label', 'Hide API key');
    elements.toggleKeyVisibility.setAttribute('aria-pressed', 'true');
  } else {
    maskApiKeyInput();
  }
}

function bindEvents() {
  elements.form.addEventListener('submit', handleSave);
  elements.toggleKeyVisibility.addEventListener('click', handleToggleKeyVisibility);
  elements.clearKeyBtn.addEventListener('click', openClearConfirmation);
  elements.cancelClearBtn.addEventListener('click', () => closeClearConfirmation(true));
  elements.confirmClearBtn.addEventListener('click', handleConfirmClearKey);

  elements.apiKeyInput.addEventListener('input', () => {
    setFieldError(elements.apiKeyInput, elements.apiKeyError);
  });
  elements.modelInput.addEventListener('input', () => {
    setFieldError(elements.modelInput, elements.modelError);
  });
  elements.toneSelect.addEventListener('change', () => {
    syncTonePills(elements.toneSelect.value);
    setFieldError(elements.toneSelect, elements.toneError);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !elements.clearConfirm.hidden) {
      closeClearConfirmation(true);
    }
  });

  // Sync active state and sliding pill indicator on top navigation links.
  const navLinks = Array.from(document.querySelectorAll('.nav-link'));
  const initialActive = navLinks.find((item) => item.classList.contains('nav-link-active')) || navLinks[0];
  if (initialActive) {
    requestAnimationFrame(() => updateNavIndicator(initialActive, true));
    window.addEventListener('load', () => {
      const current = navLinks.find((item) => item.classList.contains('nav-link-active')) || navLinks[0];
      if (current) {
        updateNavIndicator(current, true);
      }
    }, { once: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        const current = navLinks.find((item) => item.classList.contains('nav-link-active')) || navLinks[0];
        if (current) {
          updateNavIndicator(current, true);
        }
      });
    }
  }
  for (const link of navLinks) {
    link.addEventListener('click', () => {
      for (const item of navLinks) {
        item.classList.toggle('nav-link-active', item === link);
      }
      updateNavIndicator(link, false);
    });
  }
  window.addEventListener('resize', () => {
    const current = navLinks.find((item) => item.classList.contains('nav-link-active')) || navLinks[0];
    if (current) {
      updateNavIndicator(current, true);
    }
  });

  // Wipe unsaved secret input if the user navigates away or closes the tab.
  window.addEventListener('pagehide', wipeApiKeyInput);
}

async function init() {
  if (elements.version) {
    elements.version.textContent = `v${APP_VERSION}`;
  }
  populateToneOptions();
  bindEvents();
  await loadSettings();
}

init();
