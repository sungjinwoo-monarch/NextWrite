/**
 * Thin wrapper around chrome.storage.local.
 *
 * Security note: NextWrite intentionally uses chrome.storage.local (never
 * chrome.storage.sync) so API keys are not replicated to cloud sync servers.
 * Values stored here are never logged to the console.
 */

import { DEFAULT_MODEL, DEFAULT_TONE, STORAGE_KEYS } from './constants.js';

/**
 * @typedef {Object} NextWriteSettings
 * @property {string} apiKey
 * @property {string} modelId
 * @property {string} defaultTone
 */

/**
 * Read all user settings from device-local storage.
 * @returns {Promise<NextWriteSettings>}
 */
export async function getSettings() {
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.API_KEY,
    STORAGE_KEYS.MODEL_ID,
    STORAGE_KEYS.DEFAULT_TONE,
  ]);

  return {
    apiKey: typeof stored[STORAGE_KEYS.API_KEY] === 'string' ? stored[STORAGE_KEYS.API_KEY] : '',
    modelId:
      typeof stored[STORAGE_KEYS.MODEL_ID] === 'string'
        ? stored[STORAGE_KEYS.MODEL_ID]
        : DEFAULT_MODEL,
    defaultTone:
      typeof stored[STORAGE_KEYS.DEFAULT_TONE] === 'string'
        ? stored[STORAGE_KEYS.DEFAULT_TONE]
        : DEFAULT_TONE,
  };
}

/**
 * Persist a partial subset of settings to device-local storage.
 * @param {Partial<NextWriteSettings>} partial
 * @returns {Promise<void>}
 */
export async function saveSettings(partial) {
  const updates = {};

  if (typeof partial.apiKey === 'string') {
    updates[STORAGE_KEYS.API_KEY] = partial.apiKey.trim();
  }
  if (typeof partial.modelId === 'string') {
    updates[STORAGE_KEYS.MODEL_ID] = partial.modelId.trim();
  }
  if (typeof partial.defaultTone === 'string') {
    updates[STORAGE_KEYS.DEFAULT_TONE] = partial.defaultTone.trim();
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
}

/**
 * Remove the stored OpenRouter API key from local storage.
 * @returns {Promise<void>}
 */
export async function clearApiKey() {
  await chrome.storage.local.remove(STORAGE_KEYS.API_KEY);
}
