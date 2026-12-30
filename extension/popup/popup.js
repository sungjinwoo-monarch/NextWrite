/**
 * NextWrite popup writing workflow controller (Milestone 4).
 *
 * Security & architecture notes:
 * - Communicates exclusively with the background service worker using the
 *   shared message contract (GET_STATUS, TRANSFORM_TEXT, CANCEL_REQUEST).
 * - Never accesses chrome.storage.local, never holds API keys, and never calls
 *   OpenRouter directly.
 * - Renders all AI output strictly as plain text (textarea.value / textContent).
 * - Keeps toolbar popup activation separate from future content-script injection.
 * - Never logs user writing or credentials.
 */

import {
  APP_VERSION,
  DEFAULT_TONE,
  ERROR_CODES,
  LIMITS,
  WRITING_ACTIONS,
} from '../shared/constants.js';
import { MESSAGE_TYPES, validateMessage } from '../shared/messages.js';
import { TONE_OPTIONS, validateTone } from '../shared/settings.js';

/**
 * Generate a unique request ID for correlating cancellation and stale responses.
 * @returns {string}
 */
export function createRequestId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `nw-${globalThis.crypto.randomUUID()}`;
  }
  return `nw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Format the character counter text.
 * @param {number} count
 * @returns {string}
 */
export function formatCharCount(count) {
  return `${count.toLocaleString('en-US')} / ${LIMITS.MAX_INPUT_CHARS.toLocaleString('en-US')}`;
}

/**
 * Create a testable popup controller decoupled from browser globals.
 *
 * @param {{
 *   view: {
 *     setVersion: (version: string) => void,
 *     setConfigNotice: (message: string) => void,
 *     setFeedback: (kind: 'success' | 'error' | null, message?: string) => void,
 *     setInputValue: (text: string) => void,
 *     getInputValue: () => string,
 *     setInputInvalid: (invalid: boolean) => void,
 *     setCharCount: (text: string, isOverLimit: boolean) => void,
 *     setAction: (action: string) => void,
 *     setToneVisible: (visible: boolean) => void,
 *     setToneValue: (tone: string) => void,
 *     getToneValue: () => string,
 *     setLoading: (loading: boolean) => void,
 *     setResult: (text: string) => void,
 *     focusInput: () => void,
 *   },
 *   sendMessage: (message: Record<string, unknown>) => Promise<Record<string, unknown>>,
 *   writeClipboard?: (text: string) => Promise<void>,
 *   generateRequestId?: () => string,
 *   openOptionsPage?: () => void,
 * }} deps
 */
export function createPopupController(deps) {
  const {
    view,
    sendMessage,
    writeClipboard,
    generateRequestId = createRequestId,
    openOptionsPage = () => {},
  } = deps;

  const state = {
    action: WRITING_ACTIONS.GRAMMAR,
    tone: DEFAULT_TONE,
    resultText: '',
    activeRequestId: null,
    isLoading: false,
    hasApiKey: true,
    hasModel: true,
  };

  function syncCharCount() {
    const length = view.getInputValue().length;
    const isOverLimit = length > LIMITS.MAX_INPUT_CHARS;
    view.setCharCount(formatCharCount(length), isOverLimit);
    view.setInputInvalid(isOverLimit);
    return { length, isOverLimit };
  }

  function clearResult() {
    state.resultText = '';
    view.setResult('');
  }

  function applyConfigNotice() {
    if (!state.hasApiKey && !state.hasModel) {
      view.setConfigNotice('API key and model ID are not configured.');
    } else if (!state.hasApiKey) {
      view.setConfigNotice('OpenRouter API key is not configured.');
    } else if (!state.hasModel) {
      view.setConfigNotice('No OpenRouter model ID is configured.');
    } else {
      view.setConfigNotice('');
    }
  }

  function selectAction(action) {
    if (state.isLoading) {
      return;
    }
    const validActions = new Set(Object.values(WRITING_ACTIONS));
    if (!validActions.has(action)) {
      return;
    }
    state.action = action;
    view.setAction(action);
    view.setToneVisible(action === WRITING_ACTIONS.TONE);
    view.setFeedback(null);
  }

  function selectTone(rawTone) {
    if (state.isLoading) {
      return;
    }
    const check = validateTone(rawTone);
    if (check.ok) {
      state.tone = check.value;
      view.setToneValue(check.value);
    }
  }

  function handleInputChange() {
    syncCharCount();
    clearResult();
    view.setFeedback(null);
  }

  async function init() {
    view.setVersion(`v${APP_VERSION}`);
    view.setAction(state.action);
    view.setToneVisible(state.action === WRITING_ACTIONS.TONE);
    view.setToneValue(state.tone);
    view.setLoading(false);
    clearResult();
    syncCharCount();

    try {
      const response = await sendMessage({ type: MESSAGE_TYPES.GET_STATUS });
      if (response && response.ok === true) {
        state.hasApiKey = Boolean(response.hasApiKey);
        state.hasModel = Boolean(response.hasModel);
        applyConfigNotice();

        const toneCheck = validateTone(response.defaultTone);
        if (toneCheck.ok) {
          state.tone = toneCheck.value;
          view.setToneValue(toneCheck.value);
        }
      } else {
        view.setFeedback('error', 'Could not read NextWrite status from the background worker.');
      }
    } catch {
      view.setFeedback('error', 'Could not communicate with the background service worker.');
    }
  }

  async function submit() {
    if (state.isLoading) {
      return { ok: false, code: ERROR_CODES.INVALID_MESSAGE, ignored: true };
    }

    view.setFeedback(null);

    const text = view.getInputValue();
    const { isOverLimit } = syncCharCount();
    if (isOverLimit) {
      view.setFeedback(
        'error',
        `Input exceeds the maximum length of ${LIMITS.MAX_INPUT_CHARS.toLocaleString('en-US')} characters.`
      );
      return { ok: false, code: ERROR_CODES.INPUT_TOO_LARGE };
    }

    if (text.trim().length === 0) {
      view.setInputInvalid(true);
      view.setFeedback('error', 'Enter some text before running an action.');
      return { ok: false, code: ERROR_CODES.INPUT_EMPTY };
    }

    const requestId = generateRequestId();
    const payload = {
      action: state.action,
      text,
      requestId,
    };

    if (state.action === WRITING_ACTIONS.TONE) {
      const toneCheck = validateTone(view.getToneValue() || state.tone);
      if (!toneCheck.ok) {
        view.setFeedback('error', toneCheck.error);
        return { ok: false, code: toneCheck.code };
      }
      state.tone = toneCheck.value;
      payload.tone = toneCheck.value;
    }

    const message = {
      type: MESSAGE_TYPES.TRANSFORM_TEXT,
      payload,
    };

    const messageCheck = validateMessage(message);
    if (!messageCheck.ok) {
      view.setFeedback('error', messageCheck.error);
      return { ok: false, code: messageCheck.code };
    }

    state.isLoading = true;
    state.activeRequestId = requestId;
    clearResult();
    view.setLoading(true);

    let response;
    try {
      response = await sendMessage(message);
    } catch {
      if (state.activeRequestId !== requestId) {
        return { ok: false, code: ERROR_CODES.REQUEST_CANCELLED, stale: true };
      }
      state.activeRequestId = null;
      state.isLoading = false;
      view.setLoading(false);
      view.setFeedback('error', 'Could not reach the background service worker. Please try again.');
      return { ok: false, code: ERROR_CODES.NETWORK_ERROR };
    }

    // Ignore responses from cancelled or superseded requests.
    if (state.activeRequestId !== requestId) {
      return { ok: false, code: ERROR_CODES.REQUEST_CANCELLED, stale: true };
    }

    state.activeRequestId = null;
    state.isLoading = false;
    view.setLoading(false);

    if (response && response.ok === true && typeof response.text === 'string' && response.text.length > 0) {
      state.resultText = response.text;
      view.setResult(response.text);
      return { ok: true, text: response.text };
    }

    if (response && response.code === ERROR_CODES.REQUEST_CANCELLED) {
      view.setFeedback('success', 'Request cancelled.');
      return response;
    }

    if (response && response.code === ERROR_CODES.MISSING_API_KEY) {
      state.hasApiKey = false;
      applyConfigNotice();
    } else if (response && response.code === ERROR_CODES.MISSING_MODEL) {
      state.hasModel = false;
      applyConfigNotice();
    }

    const errorMessage =
      response && typeof response.error === 'string' && response.error.trim().length > 0
        ? response.error
        : 'Received an unexpected response. Please try again.';
    view.setFeedback('error', errorMessage);
    return {
      ok: false,
      code: response && typeof response.code === 'string' ? response.code : ERROR_CODES.INVALID_RESPONSE,
      error: errorMessage,
    };
  }

  async function cancel() {
    if (!state.isLoading || !state.activeRequestId) {
      return { ok: true, cancelled: false };
    }

    const requestId = state.activeRequestId;
    state.activeRequestId = null;
    state.isLoading = false;
    view.setLoading(false);
    view.setFeedback('success', 'Request cancelled.');

    try {
      await sendMessage({
        type: MESSAGE_TYPES.CANCEL_REQUEST,
        requestId,
      });
    } catch {
      // Cancellation is best-effort; UI is already restored.
    }

    return { ok: true, cancelled: true };
  }

  async function copyResult() {
    if (!state.resultText) {
      view.setFeedback('error', 'There is no result to copy.');
      return { ok: false };
    }

    if (typeof writeClipboard !== 'function') {
      view.setFeedback('error', 'Clipboard copy is not available. Select and copy the text manually.');
      return { ok: false };
    }

    try {
      await writeClipboard(state.resultText);
      view.setFeedback('success', 'Copied result to clipboard.');
      return { ok: true };
    } catch {
      view.setFeedback('error', 'Failed to copy to clipboard. Select and copy the text manually.');
      return { ok: false };
    }
  }

  function replaceInput() {
    if (!state.resultText) {
      view.setFeedback('error', 'There is no result to apply.');
      return { ok: false };
    }

    view.setInputValue(state.resultText);
    clearResult();
    syncCharCount();
    view.focusInput();
    view.setFeedback('success', 'Replaced input text.');
    return { ok: true };
  }

  function openSettings() {
    openOptionsPage();
  }

  return {
    getState: () => ({ ...state }),
    init,
    selectAction,
    selectTone,
    handleInputChange,
    submit,
    cancel,
    copyResult,
    replaceInput,
    openSettings,
  };
}

/**
 * Bind the popup controller to the live DOM inside popup.html.
 */
function mountPopup() {
  const versionEl = document.getElementById('version');
  const openOptionsBtn = document.getElementById('open-options');
  const configBanner = document.getElementById('config-banner');
  const configMessage = document.getElementById('config-message');
  const configSettingsBtn = document.getElementById('config-settings-btn');
  const feedbackBanner = document.getElementById('feedback-banner');
  const form = document.getElementById('popup-form');
  const inputText = document.getElementById('input-text');
  const charCount = document.getElementById('char-count');
  const actionButtons = Array.from(document.querySelectorAll('.action-btn'));
  const actionIndicator = document.getElementById('action-indicator');
  const toneField = document.getElementById('tone-field');
  let indicatorInitialized = false;

  function moveActionIndicator(activeBtn, instant = false) {
    if (!actionIndicator || !activeBtn || activeBtn.offsetWidth <= 0) {
      return;
    }
    const shouldSnap = instant || !indicatorInitialized;
    if (shouldSnap) {
      actionIndicator.style.transition = 'none';
    }
    actionIndicator.style.width = `${activeBtn.offsetWidth}px`;
    actionIndicator.style.transform = `translateX(${activeBtn.offsetLeft - 2}px)`;
    actionIndicator.classList.add('is-ready');
    if (shouldSnap) {
      void actionIndicator.offsetWidth;
      actionIndicator.style.transition = '';
      indicatorInitialized = true;
    }
  }
  const toneSelect = document.getElementById('tone-select');
  const submitBtn = document.getElementById('submit-btn');
  const cancelBtn = document.getElementById('cancel-btn');
  const loadingPanel = document.getElementById('loading-panel');
  const resultPanel = document.getElementById('result-panel');
  const resultText = document.getElementById('result-text');
  const copyBtn = document.getElementById('copy-btn');
  const replaceBtn = document.getElementById('replace-btn');

  if (!form || !inputText || !toneSelect) {
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const tone of TONE_OPTIONS) {
    const option = document.createElement('option');
    option.value = tone.value;
    option.textContent = tone.label;
    fragment.appendChild(option);
  }
  toneSelect.appendChild(fragment);

  const view = {
    setVersion(version) {
      if (versionEl) {
        versionEl.textContent = version;
      }
    },
    setConfigNotice(message) {
      if (!configBanner || !configMessage) {
        return;
      }
      if (message) {
        configMessage.textContent = message;
        configBanner.hidden = false;
      } else {
        configMessage.textContent = '';
        configBanner.hidden = true;
      }
    },
    setFeedback(kind, message = '') {
      if (!feedbackBanner) {
        return;
      }
      if (!kind || !message) {
        feedbackBanner.hidden = true;
        feedbackBanner.textContent = '';
        feedbackBanner.className = 'banner';
        return;
      }
      feedbackBanner.textContent = message;
      feedbackBanner.className = `banner banner-${kind}`;
      feedbackBanner.setAttribute('role', kind === 'error' ? 'alert' : 'status');
      feedbackBanner.hidden = false;
    },
    setInputValue(text) {
      inputText.value = text;
    },
    getInputValue() {
      return inputText.value;
    },
    setInputInvalid(invalid) {
      if (invalid) {
        inputText.setAttribute('aria-invalid', 'true');
      } else {
        inputText.removeAttribute('aria-invalid');
      }
    },
    setCharCount(text, isOverLimit) {
      if (!charCount) {
        return;
      }
      charCount.textContent = text;
      charCount.className = isOverLimit ? 'counter counter-error' : 'counter';
    },
    setAction(action) {
      let activeBtn = null;
      for (const btn of actionButtons) {
        const isSelected = btn.dataset.action === action;
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        if (isSelected) {
          activeBtn = btn;
        }
      }
      moveActionIndicator(activeBtn, false);
    },
    setToneVisible(visible) {
      if (toneField) {
        toneField.hidden = !visible;
      }
    },
    setToneValue(tone) {
      toneSelect.value = tone;
    },
    getToneValue() {
      return toneSelect.value;
    },
    setLoading(loading) {
      inputText.disabled = loading;
      toneSelect.disabled = loading;
      for (const btn of actionButtons) {
        btn.disabled = loading;
      }
      if (submitBtn) {
        submitBtn.disabled = loading;
      }
      if (cancelBtn) {
        cancelBtn.hidden = !loading;
        cancelBtn.disabled = !loading;
      }
      if (loadingPanel) {
        loadingPanel.hidden = !loading;
      }
      if (copyBtn) {
        copyBtn.disabled = loading;
      }
      if (replaceBtn) {
        replaceBtn.disabled = loading;
      }
    },
    setResult(text) {
      if (!resultPanel || !resultText) {
        return;
      }
      if (text) {
        resultText.value = text;
        resultPanel.hidden = false;
      } else {
        resultText.value = '';
        resultPanel.hidden = true;
      }
    },
    focusInput() {
      inputText.focus();
    },
  };

  const controller = createPopupController({
    view,
    sendMessage: (message) => chrome.runtime.sendMessage(message),
    writeClipboard:
      navigator.clipboard && typeof navigator.clipboard.writeText === 'function'
        ? (text) => navigator.clipboard.writeText(text)
        : undefined,
    openOptionsPage: () => chrome.runtime.openOptionsPage(),
  });

  if (openOptionsBtn) {
    openOptionsBtn.addEventListener('click', () => controller.openSettings());
  }
  if (configSettingsBtn) {
    configSettingsBtn.addEventListener('click', () => controller.openSettings());
  }
  inputText.addEventListener('input', () => controller.handleInputChange());
  for (const btn of actionButtons) {
    btn.addEventListener('click', () => controller.selectAction(btn.dataset.action));
  }
  toneSelect.addEventListener('change', () => controller.selectTone(toneSelect.value));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    controller.submit();
  });
  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => controller.cancel());
  }
  if (copyBtn) {
    copyBtn.addEventListener('click', () => controller.copyResult());
  }
  if (replaceBtn) {
    replaceBtn.addEventListener('click', () => controller.replaceInput());
  }

  controller.init();
  window.addEventListener('resize', () => {
    const activeBtn = actionButtons.find((btn) => btn.dataset.action === controller.getState().action);
    moveActionIndicator(activeBtn, true);
  });
}

if (typeof document !== 'undefined') {
  mountPopup();
}
