/**
 * OpenRouter Chat Completions API client (background service worker only).
 *
 * Security & privacy notes:
 * - Reads API key and model ID strictly from chrome.storage.local via storage.js.
 * - Never logs API keys, user text, request headers, or raw upstream errors.
 * - Never sends active tab URLs, page titles, HTTP-Referer, or host metadata.
 * - Sanitizes all HTTP, network, timeout, and malformed-response errors into
 *   consistent structured objects without leaking sensitive details.
 */

import {
  APP_NAME,
  ERROR_CODES,
  LIMITS,
  OPENROUTER_API_URL,
} from '../shared/constants.js';
import { getUtf8ByteLength } from '../shared/messages.js';
import { validateApiKeyInput, validateModelId } from '../shared/settings.js';
import { getSettings } from '../shared/storage.js';
import { buildMessages } from './prompt-builder.js';

/**
 * Create a standardized failure result object.
 * @param {string} code
 * @param {string} error
 * @param {{ status?: number, retryAfterSeconds?: number }} [meta]
 * @returns {{ ok: false, code: string, error: string, status?: number, retryAfterSeconds?: number }}
 */
function failure(code, error, meta = {}) {
  const result = { ok: false, code, error };
  if (typeof meta.status === 'number') {
    result.status = meta.status;
  }
  if (typeof meta.retryAfterSeconds === 'number') {
    result.retryAfterSeconds = meta.retryAfterSeconds;
  }
  return result;
}

/**
 * Parse a safe numeric Retry-After header (seconds only).
 * Never echoes arbitrary header text.
 * @param {Headers | { get?: (name: string) => string | null } | undefined} headers
 * @returns {number | undefined}
 */
function parseRetryAfterSeconds(headers) {
  if (!headers || typeof headers.get !== 'function') {
    return undefined;
  }
  const raw = headers.get('retry-after');
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!/^\d{1,5}$/.test(trimmed)) {
    return undefined;
  }
  const seconds = Number.parseInt(trimmed, 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

/**
 * Map non-2xx HTTP status codes to safe, consistent error objects.
 * Never includes upstream response bodies or credential details.
 * @param {Response} response
 */
function mapHttpError(response) {
  const status = response.status;

  if (status === 401) {
    return failure(
      ERROR_CODES.UNAUTHORIZED,
      'Invalid or rejected OpenRouter API key. Check your key in Settings.',
      { status }
    );
  }

  if (status === 402) {
    return failure(
      ERROR_CODES.INSUFFICIENT_CREDITS,
      'Insufficient OpenRouter credits for this request.',
      { status }
    );
  }

  if (status === 403) {
    return failure(
      ERROR_CODES.FORBIDDEN,
      'Access was denied by OpenRouter for the configured key or model.',
      { status }
    );
  }

  if (status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(response.headers);
    const message = retryAfterSeconds
      ? `Rate limit reached. Please wait about ${retryAfterSeconds} seconds and try again.`
      : 'Rate limit reached. Please wait a moment and try again.';
    return failure(ERROR_CODES.RATE_LIMITED, message, { status, retryAfterSeconds });
  }

  if (status >= 500 && status <= 599) {
    return failure(
      ERROR_CODES.SERVER_ERROR,
      'OpenRouter encountered a server error. Please try again shortly.',
      { status }
    );
  }

  if (status === 404) {
    return failure(
      ERROR_CODES.API_ERROR,
      'The configured model was not found on OpenRouter.',
      { status }
    );
  }

  if (status === 400) {
    return failure(
      ERROR_CODES.API_ERROR,
      'OpenRouter rejected the request. Check your model ID and input text.',
      { status }
    );
  }

  return failure(ERROR_CODES.API_ERROR, 'OpenRouter request failed.', { status });
}

/**
 * Read, parse, and validate an OpenRouter Chat Completions JSON response.
 * @param {Response} response
 * @param {string} modelId
 */
async function parseAndValidateResponse(response, modelId) {
  let rawText;
  try {
    rawText = await response.text();
  } catch {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'Could not read the response from OpenRouter.'
    );
  }

  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'Received an empty response from OpenRouter.'
    );
  }

  if (getUtf8ByteLength(rawText) > LIMITS.MAX_RESPONSE_BYTES) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'OpenRouter response exceeded the maximum allowed size.'
    );
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'Received malformed JSON from OpenRouter.'
    );
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'Received an unexpected response format from OpenRouter.'
    );
  }

  if ('error' in data && data.error && !Array.isArray(data.choices)) {
    return failure(
      ERROR_CODES.API_ERROR,
      'OpenRouter returned an error instead of a completion.'
    );
  }

  if (!Array.isArray(data.choices) || data.choices.length === 0) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'OpenRouter returned no completion choices.'
    );
  }

  const firstChoice = data.choices[0];
  if (!firstChoice || typeof firstChoice !== 'object' || Array.isArray(firstChoice)) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'OpenRouter returned an invalid completion choice.'
    );
  }

  const message = firstChoice.message;
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'OpenRouter response is missing completion message content.'
    );
  }

  if (typeof message.content !== 'string' || message.content.trim().length === 0) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'OpenRouter returned empty or non-text completion content.'
    );
  }

  const transformedText = message.content.trim();
  if (transformedText.length > LIMITS.MAX_OUTPUT_CHARS) {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'AI response exceeded the maximum allowed character length.'
    );
  }

  return {
    ok: true,
    text: transformedText,
    model: modelId,
  };
}

/**
 * Execute a text transformation request against OpenRouter.
 *
 * @param {{ action?: unknown, text?: unknown, tone?: unknown }} input
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   getSettingsImpl?: typeof getSettings,
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 *   boundary?: string
 * }} [options]
 * @returns {Promise<
 *   | { ok: true, text: string, model: string }
 *   | { ok: false, code: string, error: string, status?: number, retryAfterSeconds?: number }
 * >}
 */
export async function transformText(input, options = {}) {
  const promptResult = buildMessages(input, { boundary: options.boundary });
  if (!promptResult.ok) {
    return failure(promptResult.code, promptResult.error);
  }

  const getSettingsImpl = options.getSettingsImpl ?? getSettings;
  let settings;
  try {
    settings = await getSettingsImpl();
  } catch {
    return failure(
      ERROR_CODES.API_ERROR,
      'Could not read NextWrite settings from local storage.'
    );
  }

  const rawApiKey = typeof settings?.apiKey === 'string' ? settings.apiKey.trim() : '';
  if (rawApiKey.length === 0) {
    return failure(
      ERROR_CODES.MISSING_API_KEY,
      'OpenRouter API key is not configured. Add it in NextWrite Settings.'
    );
  }

  const apiKeyCheck = validateApiKeyInput(rawApiKey);
  if (!apiKeyCheck.ok) {
    return failure(
      ERROR_CODES.INVALID_API_KEY,
      'Stored OpenRouter API key format is invalid. Update it in Settings.'
    );
  }

  const rawModelId = typeof settings?.modelId === 'string' ? settings.modelId.trim() : '';
  if (rawModelId.length === 0) {
    return failure(
      ERROR_CODES.MISSING_MODEL,
      'No OpenRouter model ID is configured. Set one in NextWrite Settings.'
    );
  }

  const modelCheck = validateModelId(rawModelId);
  if (!modelCheck.ok) {
    return failure(
      ERROR_CODES.INVALID_MODEL_ID,
      'Stored OpenRouter model ID is invalid. Update it in Settings.'
    );
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return failure(ERROR_CODES.NETWORK_ERROR, 'Network client is unavailable.');
  }

  const externalSignal = options.signal;
  if (externalSignal?.aborted) {
    return failure(ERROR_CODES.REQUEST_CANCELLED, 'Request was cancelled.');
  }

  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : LIMITS.REQUEST_TIMEOUT_MS;

  const controller = new AbortController();
  let timedOut = false;
  let cancelledByCaller = false;

  const onExternalAbort = () => {
    cancelledByCaller = true;
    controller.abort();
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response;
  try {
    response = await fetchImpl(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKeyCheck.value}`,
        'Content-Type': 'application/json',
        'X-Title': APP_NAME,
      },
      body: JSON.stringify({
        model: modelCheck.value,
        messages: promptResult.messages,
      }),
      signal: controller.signal,
    });
  } catch {
    if (timedOut) {
      return failure(
        ERROR_CODES.REQUEST_TIMEOUT,
        'The request to OpenRouter timed out. Please try again.'
      );
    }
    if (cancelledByCaller || externalSignal?.aborted) {
      return failure(ERROR_CODES.REQUEST_CANCELLED, 'Request was cancelled.');
    }
    return failure(
      ERROR_CODES.NETWORK_ERROR,
      'Network error while contacting OpenRouter. Check your connection and try again.'
    );
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  if (!response || typeof response.ok !== 'boolean') {
    return failure(
      ERROR_CODES.INVALID_RESPONSE,
      'Received an invalid HTTP response from OpenRouter.'
    );
  }

  if (!response.ok) {
    return mapHttpError(response);
  }

  return parseAndValidateResponse(response, modelCheck.value);
}
