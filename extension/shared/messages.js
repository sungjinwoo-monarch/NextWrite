/**
 * Message contract and strict validation helpers for runtime messaging.
 * Validates sender context, payload shape, and UTF-8/character size limits.
 */

import {
  ERROR_CODES,
  LIMITS,
  TONE_PRESETS,
  VALID_WRITING_ACTIONS,
} from './constants.js';

export const MESSAGE_TYPES = Object.freeze({
  TRANSFORM_TEXT: 'nextwrite:transform-text',
  CANCEL_REQUEST: 'nextwrite:cancel-request',
  GET_STATUS: 'nextwrite:get-status',
  INLINE_TRIGGER: 'nextwrite:inline-trigger',
});

export const CONTENT_SCRIPT_ALLOWED_MESSAGE_TYPES = Object.freeze([
  MESSAGE_TYPES.TRANSFORM_TEXT,
  MESSAGE_TYPES.CANCEL_REQUEST,
]);

export const SENDER_SCOPES = Object.freeze({
  EXTENSION_ONLY: 'extension_only',
  EXTENSION_OR_CONTENT: 'extension_or_content',
});

const VALID_MESSAGE_TYPES = new Set(Object.values(MESSAGE_TYPES));
const VALID_ACTIONS_SET = new Set(VALID_WRITING_ACTIONS);
const VALID_TONES_SET = new Set(TONE_PRESETS);
const textEncoder = new TextEncoder();

/**
 * Compute exact UTF-8 byte length of a string.
 * @param {string} value
 * @returns {number}
 */
export function getUtf8ByteLength(value) {
  return textEncoder.encode(value).byteLength;
}

/**
 * Build a normalized validation result.
 * @param {boolean} ok
 * @param {string} [code]
 * @param {string} [error]
 * @returns {{ ok: boolean, code?: string, error?: string }}
 */
function result(ok, code, error) {
  return ok ? { ok: true } : { ok: false, code, error };
}

/**
 * Validate whether a value is a plain object (not null, not an array).
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isWebUrl(url) {
  if (typeof url !== 'string' || url.length === 0) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validate the chrome.runtime.MessageSender context.
 * @param {chrome.runtime.MessageSender | null | undefined} sender
 * @param {string} expectedExtensionId
 * @param {'extension_only' | 'extension_or_content'} [scope]
 * @returns {{ ok: boolean, code?: string, error?: string }}
 */
export function validateSender(
  sender,
  expectedExtensionId,
  scope = SENDER_SCOPES.EXTENSION_OR_CONTENT
) {
  if (!isPlainObject(sender) || typeof expectedExtensionId !== 'string' || !expectedExtensionId) {
    return result(false, ERROR_CODES.INVALID_SENDER, 'Missing sender or extension context.');
  }

  if (sender.id !== expectedExtensionId) {
    return result(false, ERROR_CODES.INVALID_SENDER, 'Message rejected from untrusted extension ID.');
  }

  const extensionOrigin = `chrome-extension://${expectedExtensionId}/`;
  const hasTab = sender.tab !== undefined;

  if (scope === SENDER_SCOPES.EXTENSION_ONLY) {
    const isExtensionPage =
      !hasTab &&
      typeof sender.url === 'string' &&
      sender.url.startsWith(extensionOrigin);

    if (!isExtensionPage) {
      return result(
        false,
        ERROR_CODES.INVALID_SENDER,
        'This message is restricted to extension pages.'
      );
    }
    return result(true);
  }

  if (hasTab) {
    if (
      !isPlainObject(sender.tab) ||
      typeof sender.tab.id !== 'number' ||
      !Number.isInteger(sender.tab.id) ||
      sender.tab.id < 0
    ) {
      return result(false, ERROR_CODES.INVALID_SENDER, 'Invalid tab context in content-script sender.');
    }
    if (typeof sender.url === 'string' && !isWebUrl(sender.url)) {
      return result(
        false,
        ERROR_CODES.INVALID_SENDER,
        'Content-script messages are only permitted from http(s) web pages.'
      );
    }
    return result(true);
  }

  if (typeof sender.url !== 'string' || !sender.url.startsWith(extensionOrigin)) {
    return result(false, ERROR_CODES.INVALID_SENDER, 'Unrecognized extension sender URL.');
  }

  return result(true);
}

/**
 * Validate user input text against emptiness, character limit, and UTF-8 byte limit.
 * @param {unknown} text
 * @param {{ maxChars?: number, maxBytes?: number }} [limits]
 * @returns {{ ok: boolean, code?: string, error?: string }}
 */
export function validateTextSize(text, limits = {}) {
  const maxChars = limits.maxChars ?? LIMITS.MAX_INPUT_CHARS;
  const maxBytes = limits.maxBytes ?? LIMITS.MAX_PAYLOAD_BYTES;

  if (typeof text !== 'string') {
    return result(false, ERROR_CODES.INVALID_MESSAGE, 'Text must be a string.');
  }

  if (text.trim().length === 0) {
    return result(false, ERROR_CODES.INPUT_EMPTY, 'Text cannot be empty.');
  }

  if (text.length > maxChars) {
    return result(
      false,
      ERROR_CODES.INPUT_TOO_LARGE,
      `Text exceeds the maximum length of ${maxChars} characters.`
    );
  }

  if (getUtf8ByteLength(text) > maxBytes) {
    return result(
      false,
      ERROR_CODES.PAYLOAD_TOO_LARGE,
      `Text exceeds the maximum size of ${maxBytes} bytes.`
    );
  }

  return result(true);
}

/**
 * Validate an incoming runtime message against type allowlist, schema, and size limits.
 * @param {unknown} message
 * @param {{ maxChars?: number, maxPayloadBytes?: number }} [limits]
 * @returns {{ ok: boolean, code?: string, error?: string }}
 */
export function validateMessage(message, limits = {}) {
  const maxChars = limits.maxChars ?? LIMITS.MAX_INPUT_CHARS;
  const maxPayloadBytes = limits.maxPayloadBytes ?? LIMITS.MAX_PAYLOAD_BYTES;

  if (!isPlainObject(message)) {
    return result(false, ERROR_CODES.INVALID_MESSAGE, 'Message must be a plain object.');
  }

  let serialized;
  try {
    serialized = JSON.stringify(message);
  } catch {
    return result(false, ERROR_CODES.INVALID_MESSAGE, 'Message could not be serialized.');
  }

  if (getUtf8ByteLength(serialized) > maxPayloadBytes) {
    return result(
      false,
      ERROR_CODES.PAYLOAD_TOO_LARGE,
      `Message payload exceeds the maximum size of ${maxPayloadBytes} bytes.`
    );
  }

  if (typeof message.type !== 'string' || !VALID_MESSAGE_TYPES.has(message.type)) {
    return result(false, ERROR_CODES.INVALID_MESSAGE, 'Unknown or missing message type.');
  }

  if (message.type === MESSAGE_TYPES.GET_STATUS) {
    const allowedKeys = new Set(['type']);
    if (Object.keys(message).some((key) => !allowedKeys.has(key))) {
      return result(false, ERROR_CODES.INVALID_MESSAGE, 'Unexpected fields in status request.');
    }
    return result(true);
  }

  if (message.type === MESSAGE_TYPES.INLINE_TRIGGER) {
    return result(false, ERROR_CODES.INVALID_MESSAGE, 'Inline trigger is outbound-only.');
  }

  if (message.type === MESSAGE_TYPES.CANCEL_REQUEST) {
    if (
      typeof message.requestId !== 'string' ||
      message.requestId.trim().length === 0 ||
      message.requestId.length > LIMITS.MAX_REQUEST_ID_CHARS
    ) {
      return result(false, ERROR_CODES.INVALID_MESSAGE, 'Invalid or missing requestId.');
    }
    return result(true);
  }

  if (message.type === MESSAGE_TYPES.TRANSFORM_TEXT) {
    if (!isPlainObject(message.payload)) {
      return result(false, ERROR_CODES.INVALID_MESSAGE, 'Transform message requires a payload object.');
    }

    const { action, text, tone, requestId } = message.payload;

    if (typeof action !== 'string' || !VALID_ACTIONS_SET.has(action)) {
      return result(false, ERROR_CODES.INVALID_MESSAGE, 'Unsupported writing action.');
    }

    const textCheck = validateTextSize(text, { maxChars, maxBytes: maxPayloadBytes });
    if (!textCheck.ok) {
      return textCheck;
    }

    if (action === 'tone') {
      if (typeof tone !== 'string' || !VALID_TONES_SET.has(tone)) {
        return result(false, ERROR_CODES.INVALID_MESSAGE, 'Tone action requires a valid tone preset.');
      }
    } else if (tone !== undefined) {
      return result(false, ERROR_CODES.INVALID_MESSAGE, 'Tone is only allowed for tone adjustment.');
    }

    if (
      requestId !== undefined &&
      (typeof requestId !== 'string' ||
        requestId.trim().length === 0 ||
        requestId.length > LIMITS.MAX_REQUEST_ID_CHARS)
    ) {
      return result(false, ERROR_CODES.INVALID_MESSAGE, 'Invalid requestId.');
    }

    return result(true);
  }

  return result(false, ERROR_CODES.INVALID_MESSAGE, 'Unhandled message type.');
}
