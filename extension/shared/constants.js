/**
 * Shared constants and configuration defaults for NextWrite.
 * Single source of truth across extension modules.
 */

export const APP_NAME = 'NextWrite';
export const APP_VERSION = '0.1.0';

export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Intentionally empty: users must explicitly configure their preferred
 * OpenRouter model ID in Options (Milestone 2). NextWrite does not depend
 * on any hardcoded free model.
 */
export const DEFAULT_MODEL = '';

export const WRITING_ACTIONS = Object.freeze({
  GRAMMAR: 'grammar',
  REWRITE: 'rewrite',
  TONE: 'tone',
  SHORTEN: 'shorten',
  EXPAND: 'expand',
});

export const VALID_WRITING_ACTIONS = Object.freeze(Object.values(WRITING_ACTIONS));

export const TONE_PRESETS = Object.freeze([
  'professional',
  'casual',
  'concise',
  'friendly',
  'formal',
]);

export const DEFAULT_TONE = 'professional';

export const LIMITS = Object.freeze({
  MAX_INPUT_CHARS: 6000,
  MAX_OUTPUT_CHARS: 24000,
  MAX_PAYLOAD_BYTES: 32768,
  MAX_RESPONSE_BYTES: 262144,
  MAX_MODEL_ID_CHARS: 128,
  MAX_API_KEY_CHARS: 256,
  MAX_REQUEST_ID_CHARS: 128,
  REQUEST_TIMEOUT_MS: 30000,
});

export const STORAGE_KEYS = Object.freeze({
  API_KEY: 'openrouterApiKey',
  MODEL_ID: 'openrouterModelId',
  DEFAULT_TONE: 'defaultTone',
});

export const ERROR_CODES = Object.freeze({
  INVALID_SENDER: 'INVALID_SENDER',
  INVALID_MESSAGE: 'INVALID_MESSAGE',
  INPUT_EMPTY: 'INPUT_EMPTY',
  INPUT_TOO_LARGE: 'INPUT_TOO_LARGE',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  MISSING_API_KEY: 'MISSING_API_KEY',
  INVALID_API_KEY: 'INVALID_API_KEY',
  MISSING_MODEL: 'MISSING_MODEL',
  INVALID_MODEL_ID: 'INVALID_MODEL_ID',
  INVALID_TONE: 'INVALID_TONE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INSUFFICIENT_CREDITS: 'INSUFFICIENT_CREDITS',
  FORBIDDEN: 'FORBIDDEN',
  RATE_LIMITED: 'RATE_LIMITED',
  API_ERROR: 'API_ERROR',
  SERVER_ERROR: 'SERVER_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR',
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
  REQUEST_CANCELLED: 'REQUEST_CANCELLED',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED',
});
