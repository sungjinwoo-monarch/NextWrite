/**
 * Browser integration for Milestone 5 (Stage 1):
 * - Context-menu entries for selected text (grammar, rewrite, tone, shorten, expand).
 * - Dedicated keyboard shortcut (Ctrl+Shift+Y / Command+Shift+Y), kept strictly
 *   separate from toolbar popup activation (never _execute_action).
 * - Safe, duplicate-free menu registration with serialized re-registration.
 *
 * Stage 1 stops at validated trigger dispatch. Content-script DOM interaction
 * (Stage 2), Shadow DOM preview (Stage 3), and inline AI wiring (Stage 4) are
 * intentionally not implemented here yet.
 */

import {
  APP_NAME,
  DEFAULT_TONE,
  ERROR_CODES,
  WRITING_ACTIONS,
} from '../shared/constants.js';
import { MESSAGE_TYPES, isWebUrl } from '../shared/messages.js';
import { TONE_OPTIONS, validateTone } from '../shared/settings.js';
import { getSettings } from '../shared/storage.js';

export { isWebUrl as isInjectableUrl };

export const CONTENT_SCRIPT_FILES = Object.freeze([
  'content/dom-adapter.js',
  'content/overlay.js',
  'content/content.js',
]);

export const CONTEXT_MENU_IDS = Object.freeze({
  ROOT: 'nextwrite:root',
  GRAMMAR: 'nextwrite:action:grammar',
  REWRITE: 'nextwrite:action:rewrite',
  TONE: 'nextwrite:action:tone',
  SHORTEN: 'nextwrite:action:shorten',
  EXPAND: 'nextwrite:action:expand',
  TONE_PREFIX: 'nextwrite:tone:',
});

export const COMMAND_NAMES = Object.freeze({
  OPEN_INLINE: 'open-nextwrite-inline',
});

export const TRIGGER_SOURCES = Object.freeze({
  CONTEXT_MENU: 'context_menu',
  COMMAND: 'command',
});

const SUPPORTED_MENU_ACTIONS = new Map([
  [CONTEXT_MENU_IDS.GRAMMAR, WRITING_ACTIONS.GRAMMAR],
  [CONTEXT_MENU_IDS.REWRITE, WRITING_ACTIONS.REWRITE],
  [CONTEXT_MENU_IDS.SHORTEN, WRITING_ACTIONS.SHORTEN],
  [CONTEXT_MENU_IDS.EXPAND, WRITING_ACTIONS.EXPAND],
]);

/**
 * Build the declarative context-menu item definitions for selected text.
 * Reuses TONE_OPTIONS so tone presets stay single-source-of-truth.
 * @returns {Array<chrome.contextMenus.CreateProperties>}
 */
export function buildContextMenuItems() {
  const items = [
    {
      id: CONTEXT_MENU_IDS.ROOT,
      title: APP_NAME,
      contexts: ['selection'],
    },
    {
      id: CONTEXT_MENU_IDS.GRAMMAR,
      parentId: CONTEXT_MENU_IDS.ROOT,
      title: 'Fix Grammar',
      contexts: ['selection'],
    },
    {
      id: CONTEXT_MENU_IDS.REWRITE,
      parentId: CONTEXT_MENU_IDS.ROOT,
      title: 'Rewrite',
      contexts: ['selection'],
    },
    {
      id: CONTEXT_MENU_IDS.TONE,
      parentId: CONTEXT_MENU_IDS.ROOT,
      title: 'Adjust Tone',
      contexts: ['selection'],
    },
    {
      id: CONTEXT_MENU_IDS.SHORTEN,
      parentId: CONTEXT_MENU_IDS.ROOT,
      title: 'Shorten',
      contexts: ['selection'],
    },
    {
      id: CONTEXT_MENU_IDS.EXPAND,
      parentId: CONTEXT_MENU_IDS.ROOT,
      title: 'Expand',
      contexts: ['selection'],
    },
  ];

  for (const tone of TONE_OPTIONS) {
    items.push({
      id: `${CONTEXT_MENU_IDS.TONE_PREFIX}${tone.value}`,
      parentId: CONTEXT_MENU_IDS.TONE,
      title: tone.label,
      contexts: ['selection'],
    });
  }

  return items;
}

/**
 * Parse a clicked NextWrite context-menu item ID into a validated action/tone.
 * Returns null for unrelated or parent-only menu IDs.
 * @param {unknown} menuItemId
 * @returns {{ action: string, tone?: string } | null}
 */
export function parseContextMenuItemId(menuItemId) {
  if (typeof menuItemId !== 'string') {
    return null;
  }

  if (SUPPORTED_MENU_ACTIONS.has(menuItemId)) {
    return { action: SUPPORTED_MENU_ACTIONS.get(menuItemId) };
  }

  if (menuItemId.startsWith(CONTEXT_MENU_IDS.TONE_PREFIX)) {
    const rawTone = menuItemId.slice(CONTEXT_MENU_IDS.TONE_PREFIX.length);
    const toneCheck = validateTone(rawTone);
    if (!toneCheck.ok) {
      return null;
    }
    return { action: WRITING_ACTIONS.TONE, tone: toneCheck.value };
  }

  return null;
}

/**
 * Create a serialized, duplicate-free context-menu registrar.
 * Overlapping calls (e.g., onInstalled + onStartup) are queued so removeAll()
 * and create() never interleave and cause duplicate-ID errors.
 *
 * @param {typeof chrome.contextMenus | undefined} contextMenusApi
 */
export function createContextMenuRegistrar(contextMenusApi) {
  let pendingRegistration = Promise.resolve({ ok: true, count: 0 });

  function removeAll(api) {
    return new Promise((resolve, reject) => {
      try {
        let settled = false;
        const maybePromise = api.removeAll(() => {
          if (settled) {
            return;
          }
          settled = true;
          const lastError = globalThis.chrome?.runtime?.lastError;
          if (lastError) {
            reject(new Error(lastError.message));
          } else {
            resolve();
          }
        });

        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(
            () => {
              if (!settled) {
                settled = true;
                resolve();
              }
            },
            (err) => {
              if (!settled) {
                settled = true;
                reject(err);
              }
            }
          );
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  function createItem(api, item) {
    return new Promise((resolve, reject) => {
      try {
        let settled = false;
        api.create(item, () => {
          if (settled) {
            return;
          }
          settled = true;
          const lastError = globalThis.chrome?.runtime?.lastError;
          if (lastError) {
            reject(new Error(lastError.message));
          } else {
            resolve();
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async function runRegistration() {
    if (!contextMenusApi || typeof contextMenusApi.removeAll !== 'function' || typeof contextMenusApi.create !== 'function') {
      return { ok: false, count: 0, error: 'Context menus API is unavailable.' };
    }

    const items = buildContextMenuItems();
    const seenIds = new Set();

    try {
      await removeAll(contextMenusApi);
      for (const item of items) {
        if (seenIds.has(item.id)) {
          continue;
        }
        seenIds.add(item.id);
        await createItem(contextMenusApi, item);
      }
      return { ok: true, count: seenIds.size };
    } catch {
      return { ok: false, count: 0, error: 'Failed to register context menu items.' };
    }
  }

  return function registerContextMenus() {
    pendingRegistration = pendingRegistration
      .catch(() => {})
      .then(() => runRegistration());
    return pendingRegistration;
  };
}

/**
 * Default Stage 1 trigger handler.
 * Does not log user text, does not touch API keys, and does not inject scripts yet.
 * @param {{ source: string, tabId: number, action: string, tone?: string }} request
 */
async function defaultInlineTrigger(request) {
  return {
    ok: false,
    code: ERROR_CODES.NOT_IMPLEMENTED,
    source: request.source,
    action: request.action,
    ...(request.tone ? { tone: request.tone } : {}),
    error: 'Inline content script and preview UI will be connected in Milestone 5 Stages 2–4.',
  };
}

/**
 * Validate whether a tab is eligible for on-demand inline invocation.
 * When tab.url is present (activeTab granted), non-http(s) URLs are blocked.
 * @param {chrome.tabs.Tab | undefined} tab
 * @returns {{ ok: true, tabId: number } | { ok: false, code: string, error: string }}
 */
function validateTargetTab(tab) {
  if (!tab || typeof tab.id !== 'number' || !Number.isInteger(tab.id) || tab.id < 0) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_MESSAGE,
      error: 'No valid active tab available for inline action.',
    };
  }

  if (typeof tab.url === 'string' && !isWebUrl(tab.url)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_MESSAGE,
      error: 'NextWrite cannot run on this type of browser page.',
    };
  }

  return { ok: true, tabId: tab.id };
}

/**
 * Create an on-demand inline trigger that injects the classic IIFE content
 * scripts in strict order and dispatches INLINE_TRIGGER to the active tab.
 * Never passes API keys, model IDs, or stored settings to the content script.
 *
 * @param {{
 *   scriptingApi?: typeof chrome.scripting,
 *   tabsApi?: typeof chrome.tabs
 * }} [deps]
 */
export function createInlineTrigger(deps = {}) {
  const scriptingApi = deps.scriptingApi;
  const tabsApi = deps.tabsApi;

  /** @type {Set<number>} */
  const inFlightTabs = new Set();

  return async function triggerInline(request) {
    if (!request || typeof request.tabId !== 'number' || !Number.isInteger(request.tabId) || request.tabId < 0) {
      return {
        ok: false,
        code: ERROR_CODES.INVALID_MESSAGE,
        error: 'No valid active tab available for inline action.',
      };
    }

    if (!scriptingApi || typeof scriptingApi.executeScript !== 'function' || !tabsApi || typeof tabsApi.sendMessage !== 'function') {
      return {
        ok: false,
        code: ERROR_CODES.NOT_IMPLEMENTED,
        error: 'Browser scripting API is unavailable.',
      };
    }

    if (inFlightTabs.has(request.tabId)) {
      return { ok: false, ignored: true };
    }

    inFlightTabs.add(request.tabId);
    try {
      await scriptingApi.executeScript({
        target: { tabId: request.tabId },
        files: [...CONTENT_SCRIPT_FILES],
      });

      const payload = {
        action: request.action,
        source: request.source,
      };
      if (typeof request.tone === 'string' && request.tone.length > 0) {
        payload.tone = request.tone;
      }

      const response = await tabsApi.sendMessage(request.tabId, {
        type: MESSAGE_TYPES.INLINE_TRIGGER,
        payload,
      });

      return response ?? { ok: true };
    } catch {
      return {
        ok: false,
        code: ERROR_CODES.API_ERROR,
        error: 'Could not open NextWrite on this page.',
      };
    } finally {
      inFlightTabs.delete(request.tabId);
    }
  };
}

/**
 * Create a handler for chrome.contextMenus.onClicked.
 * @param {{ onTrigger?: typeof defaultInlineTrigger }} [deps]
 */
export function createContextMenuClickHandler(deps = {}) {
  const onTrigger = deps.onTrigger ?? defaultInlineTrigger;

  return async function handleContextMenuClick(info, tab) {
    if (!info || typeof info !== 'object') {
      return { ok: false, ignored: true };
    }

    const parsed = parseContextMenuItemId(info.menuItemId);
    if (!parsed) {
      return { ok: false, ignored: true };
    }

    const tabCheck = validateTargetTab(tab);
    if (!tabCheck.ok) {
      return tabCheck;
    }

    const request = {
      source: TRIGGER_SOURCES.CONTEXT_MENU,
      tabId: tabCheck.tabId,
      action: parsed.action,
      ...(parsed.tone ? { tone: parsed.tone } : {}),
    };

    return onTrigger(request);
  };
}

/**
 * Create a handler for chrome.commands.onCommand.
 * Keeps shortcut invocation strictly separate from toolbar popup activation.
 *
 * @param {{
 *   onTrigger?: typeof defaultInlineTrigger,
 *   getSettingsImpl?: typeof getSettings
 * }} [deps]
 */
export function createCommandHandler(deps = {}) {
  const onTrigger = deps.onTrigger ?? defaultInlineTrigger;
  const getSettingsImpl = deps.getSettingsImpl ?? getSettings;

  return async function handleCommand(command, tab) {
    if (command !== COMMAND_NAMES.OPEN_INLINE) {
      return { ok: false, ignored: true };
    }

    const tabCheck = validateTargetTab(tab);
    if (!tabCheck.ok) {
      return tabCheck;
    }

    let defaultTone = DEFAULT_TONE;
    try {
      const settings = await getSettingsImpl();
      const toneCheck = validateTone(settings?.defaultTone);
      if (toneCheck.ok) {
        defaultTone = toneCheck.value;
      }
    } catch {
      // Fall back to DEFAULT_TONE if settings cannot be read.
    }

    return onTrigger({
      source: TRIGGER_SOURCES.COMMAND,
      tabId: tabCheck.tabId,
      action: WRITING_ACTIONS.GRAMMAR,
      tone: defaultTone,
    });
  };
}
