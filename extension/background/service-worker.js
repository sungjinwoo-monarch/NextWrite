/**
 * NextWrite background service worker (Manifest V3, Milestone 3).
 *
 * Security & lifecycle notes:
 * - Single gateway for OpenRouter API requests; API keys never leave the
 *   service worker or chrome.storage.local.
 * - Validates sender identity, extension-only context (content scripts are
 *   not implemented until Milestone 5), message allowlist, and payload limits.
 * - Does not register onMessageExternal, so web pages cannot message this worker.
 * - In-flight request tracking uses an ephemeral in-memory Map because MV3
 *   service workers can suspend when idle; cancellation is best-effort.
 * - Never logs API keys or user-provided text.
 */

import {
  APP_NAME,
  APP_VERSION,
  ERROR_CODES,
} from '../shared/constants.js';
import {
  MESSAGE_TYPES,
  SENDER_SCOPES,
  validateMessage,
  validateSender,
} from '../shared/messages.js';
import { getSettings } from '../shared/storage.js';
import { transformText } from './openrouter-client.js';

/**
 * Create a testable runtime message handler for the service worker.
 * @param {{
 *   getExtensionId?: () => string,
 *   transformTextImpl?: typeof transformText,
 *   getSettingsImpl?: typeof getSettings
 * }} [deps]
 */
export function createMessageHandler(deps = {}) {
  const getExtensionId = deps.getExtensionId ?? (() => chrome.runtime.id);
  const transformTextImpl = deps.transformTextImpl ?? transformText;
  const getSettingsImpl = deps.getSettingsImpl ?? getSettings;

  /** @type {Map<string, AbortController>} */
  const activeRequests = new Map();

  /**
   * Handle a validated runtime message asynchronously.
   * @param {Record<string, any>} message
   * @returns {Promise<Record<string, unknown>>}
   */
  async function routeMessage(message) {
    if (message.type === MESSAGE_TYPES.GET_STATUS) {
      const settings = await getSettingsImpl();
      return {
        ok: true,
        version: APP_VERSION,
        hasApiKey: settings.apiKey.trim().length > 0,
        hasModel: settings.modelId.trim().length > 0,
        defaultTone: settings.defaultTone,
      };
    }

    if (message.type === MESSAGE_TYPES.CANCEL_REQUEST) {
      const controller = activeRequests.get(message.requestId);
      if (!controller) {
        return { ok: true, cancelled: false };
      }
      activeRequests.delete(message.requestId);
      controller.abort();
      return { ok: true, cancelled: true };
    }

    if (message.type === MESSAGE_TYPES.TRANSFORM_TEXT) {
      const { action, text, tone, requestId } = message.payload;

      if (requestId && activeRequests.has(requestId)) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_MESSAGE,
          error: 'A request with this requestId is already in progress.',
        };
      }

      const controller = requestId ? new AbortController() : undefined;
      if (requestId && controller) {
        activeRequests.set(requestId, controller);
      }

      try {
        return await transformTextImpl(
          { action, text, tone },
          controller ? { signal: controller.signal } : undefined
        );
      } finally {
        if (requestId && activeRequests.get(requestId) === controller) {
          activeRequests.delete(requestId);
        }
      }
    }

    return {
      ok: false,
      code: ERROR_CODES.INVALID_MESSAGE,
      error: 'Unsupported message type.',
    };
  }

  /**
   * chrome.runtime.onMessage compatible listener.
   * Always returns true when sending an asynchronous response.
   */
  return function handleRuntimeMessage(message, sender, sendResponse) {
    const extensionId = getExtensionId();
    // Milestone 3 restricts all messages to extension pages only.
    const senderCheck = validateSender(sender, extensionId, SENDER_SCOPES.EXTENSION_ONLY);
    if (!senderCheck.ok) {
      sendResponse(senderCheck);
      return false;
    }

    const messageCheck = validateMessage(message);
    if (!messageCheck.ok) {
      sendResponse(messageCheck);
      return false;
    }

    routeMessage(message)
      .then((response) => {
        sendResponse(response);
      })
      .catch(() => {
        sendResponse({
          ok: false,
          code: ERROR_CODES.API_ERROR,
          error: 'An unexpected error occurred while handling the request.',
        });
      });

    return true;
  };
}

if (globalThis.chrome?.runtime) {
  chrome.runtime.onInstalled.addListener((details) => {
    console.info(`${APP_NAME} v${APP_VERSION} installed (${details.reason}).`);
  });

  chrome.runtime.onMessage.addListener(createMessageHandler());
}
