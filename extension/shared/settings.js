/**
 * Pure validation helpers for NextWrite user settings.
 * Shared by the Options page and unit tests (no DOM or Chrome API dependency).
 */

import { ERROR_CODES, LIMITS, TONE_PRESETS } from './constants.js';

export const TONE_OPTIONS = Object.freeze([
  Object.freeze({ value: 'professional', label: 'Professional' }),
  Object.freeze({ value: 'casual', label: 'Casual' }),
  Object.freeze({ value: 'friendly', label: 'Friendly' }),
  Object.freeze({ value: 'formal', label: 'Formal' }),
  Object.freeze({ value: 'concise', label: 'Concise' }),
]);

const VALID_TONES_SET = new Set(TONE_PRESETS);
const MODEL_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._/:+-]*$/;
const WHITESPACE_OR_CONTROL_PATTERN = /[\s\u0000-\u001f\u007f]/;

/**
 * Validate an optional OpenRouter API key input.
 * An empty string is allowed here so submitting a blank field preserves
 * the existing stored key without overwriting it.
 *
 * @param {unknown} rawValue
 * @returns {{ ok: boolean, value?: string, code?: string, error?: string }}
 */
export function validateApiKeyInput(rawValue) {
  if (typeof rawValue !== 'string') {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_API_KEY,
      error: 'API key must be text.',
    };
  }

  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: '' };
  }

  if (trimmed.length > LIMITS.MAX_API_KEY_CHARS) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_API_KEY,
      error: `API key must be ${LIMITS.MAX_API_KEY_CHARS} characters or fewer.`,
    };
  }

  if (WHITESPACE_OR_CONTROL_PATTERN.test(trimmed)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_API_KEY,
      error: 'API key cannot contain spaces or line breaks.',
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Validate an OpenRouter model ID.
 * An empty string is valid and means the user has not configured a model yet.
 *
 * @param {unknown} rawValue
 * @returns {{ ok: boolean, value?: string, code?: string, error?: string }}
 */
export function validateModelId(rawValue) {
  if (typeof rawValue !== 'string') {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_MODEL_ID,
      error: 'Model ID must be text.',
    };
  }

  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: '' };
  }

  if (trimmed.length > LIMITS.MAX_MODEL_ID_CHARS) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_MODEL_ID,
      error: `Model ID must be ${LIMITS.MAX_MODEL_ID_CHARS} characters or fewer.`,
    };
  }

  if (trimmed.includes('://') || !MODEL_ID_PATTERN.test(trimmed)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_MODEL_ID,
      error: 'Enter a valid model ID (for example: provider/model-name).',
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Validate the default writing tone value.
 *
 * @param {unknown} rawValue
 * @returns {{ ok: boolean, value?: string, code?: string, error?: string }}
 */
export function validateTone(rawValue) {
  if (typeof rawValue !== 'string') {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_TONE,
      error: 'Select a valid default tone.',
    };
  }

  const normalized = rawValue.trim();
  if (!VALID_TONES_SET.has(normalized)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_TONE,
      error: 'Select one of the supported tone presets.',
    };
  }

  return { ok: true, value: normalized };
}

/**
 * Validate the full Options form submission and return a safe partial update
 * object for saveSettings(). A blank API key input is intentionally omitted
 * from updates so an existing stored key is never accidentally erased.
 *
 * @param {{ apiKey?: unknown, modelId?: unknown, defaultTone?: unknown }} input
 * @returns {{
 *   ok: boolean,
 *   updates: { apiKey?: string, modelId?: string, defaultTone?: string },
 *   errors: { apiKey?: string, modelId?: string, defaultTone?: string }
 * }}
 */
export function validateSettingsForm(input) {
  const errors = {};
  const updates = {};

  const apiKeyCheck = validateApiKeyInput(input.apiKey ?? '');
  if (!apiKeyCheck.ok) {
    errors.apiKey = apiKeyCheck.error;
  } else if (apiKeyCheck.value.length > 0) {
    updates.apiKey = apiKeyCheck.value;
  }

  const modelCheck = validateModelId(input.modelId ?? '');
  if (!modelCheck.ok) {
    errors.modelId = modelCheck.error;
  } else {
    updates.modelId = modelCheck.value;
  }

  const toneCheck = validateTone(input.defaultTone ?? '');
  if (!toneCheck.ok) {
    errors.defaultTone = toneCheck.error;
  } else {
    updates.defaultTone = toneCheck.value;
  }

  return {
    ok: Object.keys(errors).length === 0,
    updates,
    errors,
  };
}
