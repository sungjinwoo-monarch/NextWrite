/**
 * NextWrite content script coordinator (Milestone 5, Stage 4).
 *
 * Classic IIFE module (no ES module imports, zero web_accessible_resources).
 *
 * Security & lifecycle notes:
 * - Never accesses chrome.storage, API keys, or OpenRouter directly.
 * - Routes all AI requests through the background service worker via
 *   TRANSFORM_TEXT and CANCEL_REQUEST.
 * - Accepts INLINE_TRIGGER only from this extension's background context
 *   (sender.id === runtime.id && !sender.tab).
 * - Guards against duplicate listener registration on repeated injections.
 * - Never modifies webpage content until the user explicitly clicks Accept.
 * - Never logs user writing or sensitive data.
 *
 * Note: Classic IIFEs cannot import ES module constants without exposing files
 * via web_accessible_resources, so the minimal message-type and limit literals
 * below mirror extension/shared/constants.js and extension/shared/messages.js.
 */
(function initNextWriteContent(globalObj) {
  'use strict';

  var MESSAGE_TYPES = Object.freeze({
    TRANSFORM_TEXT: 'nextwrite:transform-text',
    CANCEL_REQUEST: 'nextwrite:cancel-request',
    INLINE_TRIGGER: 'nextwrite:inline-trigger',
  });

  var VALID_ACTIONS = Object.freeze({
    grammar: 'Fix Grammar',
    rewrite: 'Rewrite',
    tone: 'Adjust Tone',
    shorten: 'Shorten',
    expand: 'Expand',
  });

  var TONE_LABELS = Object.freeze({
    professional: 'Professional',
    casual: 'Casual',
    friendly: 'Friendly',
    formal: 'Formal',
    concise: 'Concise',
  });

  var MAX_INPUT_CHARS = 6000;
  var MAX_PAYLOAD_BYTES = 32768;

  var textEncoder = typeof TextEncoder === 'function' ? new TextEncoder() : null;

  function getUtf8ByteLength(value) {
    if (textEncoder) {
      return textEncoder.encode(value).byteLength;
    }
    return value.length;
  }

  function createRequestId() {
    if (globalObj.crypto && typeof globalObj.crypto.randomUUID === 'function') {
      return 'nw-inline-' + globalObj.crypto.randomUUID();
    }
    return 'nw-inline-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function isValidTriggerSender(sender, expectedExtensionId) {
    if (!sender || typeof sender !== 'object' || !expectedExtensionId) {
      return false;
    }
    return sender.id === expectedExtensionId && !sender.tab;
  }

  function parseTriggerPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }
    var action = payload.action;
    if (typeof action !== 'string' || !Object.prototype.hasOwnProperty.call(VALID_ACTIONS, action)) {
      return null;
    }
    if (action === 'tone') {
      var tone = payload.tone;
      if (typeof tone !== 'string' || !Object.prototype.hasOwnProperty.call(TONE_LABELS, tone)) {
        return null;
      }
      return { action: action, tone: tone };
    }
    return { action: action };
  }

  function formatActionLabel(action, tone) {
    if (action === 'tone' && tone && Object.prototype.hasOwnProperty.call(TONE_LABELS, tone)) {
      return 'Tone: ' + TONE_LABELS[tone];
    }
    return VALID_ACTIONS[action] || 'NextWrite';
  }

  function getAnchorRect(capture) {
    if (!capture || capture.ok !== true) {
      return null;
    }
    try {
      if (capture.kind === 'contenteditable' && capture.range && typeof capture.range.getBoundingClientRect === 'function') {
        var rangeRect = capture.range.getBoundingClientRect();
        if (rangeRect && (rangeRect.width > 0 || rangeRect.height > 0)) {
          return rangeRect;
        }
      }
      if (capture.element && typeof capture.element.getBoundingClientRect === 'function') {
        return capture.element.getBoundingClientRect();
      }
    } catch {
      return null;
    }
    return null;
  }

  function validateInputLimits(text) {
    if (typeof text !== 'string' || text.trim().length === 0) {
      return { ok: false, code: 'INPUT_EMPTY', error: 'Select non-empty text before invoking NextWrite.' };
    }
    if (text.length > MAX_INPUT_CHARS) {
      return {
        ok: false,
        code: 'INPUT_TOO_LARGE',
        error: 'Selected text exceeds the maximum length of ' + MAX_INPUT_CHARS + ' characters.',
      };
    }
    if (getUtf8ByteLength(text) > MAX_PAYLOAD_BYTES) {
      return {
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        error: 'Selected text exceeds the maximum allowed payload size.',
      };
    }
    return { ok: true };
  }

  /**
   * Create a testable inline content-script controller.
   *
   * @param {{
   *   domAdapter: typeof globalThis.NextWrite.domAdapter,
   *   overlay: typeof globalThis.NextWrite.overlay,
   *   sendMessage: (message: object) => Promise<any>,
   *   getExtensionId: () => string,
   *   writeClipboard?: (text: string) => Promise<void>,
   *   generateRequestId?: () => string,
   *   document?: Document,
   *   window?: Window
   * }} deps
   */
  function createContentController(deps) {
    var domAdapter = deps.domAdapter;
    var overlayApi = deps.overlay;
    var sendMessage = deps.sendMessage;
    var getExtensionId = deps.getExtensionId;
    var writeClipboard = deps.writeClipboard;
    var generateRequestId = deps.generateRequestId || createRequestId;
    var win = deps.window || globalObj;
    var doc = deps.document || (win && win.document);

    var session = {
      activeRequestId: null,
      overlayInstance: null,
      capture: null,
      action: null,
      tone: null,
      isDestroyed: false,
    };

    function sendCancel(requestId) {
      if (!requestId) {
        return Promise.resolve({ ok: true, cancelled: false });
      }
      return Promise.resolve()
        .then(function () {
          return sendMessage({
            type: MESSAGE_TYPES.CANCEL_REQUEST,
            requestId: requestId,
          });
        })
        .catch(function () {
          return { ok: true, cancelled: false };
        });
    }

    function cancelActiveRequest() {
      var requestId = session.activeRequestId;
      if (!requestId) {
        return Promise.resolve({ ok: true, cancelled: false });
      }
      session.activeRequestId = null;
      return sendCancel(requestId);
    }

    function runTransform(overlayInstance, capture, action, tone) {
      var limitCheck = validateInputLimits(capture.originalText);
      if (!limitCheck.ok) {
        overlayInstance.setError(limitCheck.error);
        return Promise.resolve(limitCheck);
      }

      var requestId = generateRequestId();
      session.activeRequestId = requestId;
      overlayInstance.setLoading('Improving text...');

      var payload = {
        action: action,
        text: capture.originalText,
        requestId: requestId,
      };
      if (action === 'tone' && tone) {
        payload.tone = tone;
      }

      return Promise.resolve()
        .then(function () {
          return sendMessage({
            type: MESSAGE_TYPES.TRANSFORM_TEXT,
            payload: payload,
          });
        })
        .then(
          function onSuccess(response) {
            if (session.activeRequestId !== requestId || overlayInstance.getState().destroyed) {
              return { ok: false, code: 'REQUEST_CANCELLED', stale: true };
            }
            session.activeRequestId = null;

            if (response && response.ok === true && typeof response.text === 'string' && response.text.length > 0) {
              overlayInstance.setResult(response.text);
              return { ok: true, text: response.text };
            }

            if (response && response.code === 'REQUEST_CANCELLED') {
              overlayInstance.setFeedback('success', 'Request cancelled.');
              return response;
            }

            var message =
              response && typeof response.error === 'string' && response.error.trim().length > 0
                ? response.error
                : 'Could not improve the selected text. Please try again.';
            overlayInstance.setError(message);
            return {
              ok: false,
              code: (response && response.code) || 'INVALID_RESPONSE',
              error: message,
            };
          },
          function onFailure() {
            if (session.activeRequestId !== requestId || overlayInstance.getState().destroyed) {
              return { ok: false, code: 'REQUEST_CANCELLED', stale: true };
            }
            session.activeRequestId = null;
            var errorMsg = 'Could not reach the NextWrite background worker. Please try again.';
            overlayInstance.setError(errorMsg);
            return { ok: false, code: 'NETWORK_ERROR', error: errorMsg };
          }
        );
    }

    function handleInlineTrigger(message) {
      var parsed = parseTriggerPayload(message && message.payload);
      if (!parsed) {
        return Promise.resolve({ ok: false, code: 'INVALID_MESSAGE', error: 'Invalid inline trigger payload.' });
      }

      // Cancel any prior in-flight request before opening a fresh preview.
      void cancelActiveRequest();

      var capture = domAdapter.captureSelection(doc, win);
      var actionLabel = formatActionLabel(parsed.action, parsed.tone);

      if (!capture || capture.ok !== true) {
        var captureError = (capture && capture.error) || 'Select text before invoking NextWrite.';
        var errOverlay = overlayApi.createOverlay({
          document: doc,
          window: win,
          originalText: '',
          actionLabel: actionLabel,
          canReplace: false,
          onDiscard: function () {
            void cancelActiveRequest();
          },
          onRetry: function () {
            void handleInlineTrigger(message);
          },
        });
        errOverlay.setError(captureError);
        session.overlayInstance = errOverlay;
        session.capture = null;
        return Promise.resolve({
          ok: false,
          code: (capture && capture.code) || 'NO_SELECTION',
          error: captureError,
        });
      }

      var currentCapture = capture;
      var currentAction = parsed.action;
      var currentTone = parsed.tone;
      var currentOverlay = null;

      currentOverlay = overlayApi.createOverlay({
        document: doc,
        window: win,
        originalText: currentCapture.originalText,
        actionLabel: actionLabel,
        canReplace: Boolean(currentCapture.canReplace),
        anchorRect: getAnchorRect(currentCapture),
        onAccept: function (improvedText) {
          var replaceRes = domAdapter.replaceSelection(currentCapture, improvedText, doc, win);
          if (replaceRes && replaceRes.ok === true) {
            if (currentOverlay) {
              currentOverlay.destroy();
            }
          } else if (currentOverlay) {
            currentOverlay.setCanReplace(false);
            currentOverlay.setFeedback(
              'error',
              (replaceRes && replaceRes.error) || 'Could not replace text. Copy the result instead.'
            );
          }
        },
        onCopy: function (improvedText) {
          if (typeof writeClipboard !== 'function') {
            if (currentOverlay) {
              currentOverlay.setFeedback(
                'error',
                'Clipboard copy is unavailable. Select and copy the text manually.'
              );
            }
            return;
          }
          Promise.resolve()
            .then(function () {
              return writeClipboard(improvedText);
            })
            .then(
              function () {
                if (currentOverlay && !currentOverlay.getState().destroyed) {
                  currentOverlay.setFeedback('success', 'Copied improved text to clipboard.');
                }
              },
              function () {
                if (currentOverlay && !currentOverlay.getState().destroyed) {
                  currentOverlay.setFeedback(
                    'error',
                    'Failed to copy to clipboard. Select and copy the text manually.'
                  );
                }
              }
            );
        },
        onRetry: function () {
          void cancelActiveRequest();
          void runTransform(currentOverlay, currentCapture, currentAction, currentTone);
        },
        onDiscard: function () {
          void cancelActiveRequest();
        },
        onDestroy: function () {
          if (session.overlayInstance === currentOverlay) {
            session.overlayInstance = null;
            session.capture = null;
            void cancelActiveRequest();
          }
        },
      });

      session.overlayInstance = currentOverlay;
      session.capture = currentCapture;
      session.action = currentAction;
      session.tone = currentTone;

      return runTransform(currentOverlay, currentCapture, currentAction, currentTone);
    }

    function onRuntimeMessage(message, sender, sendResponse) {
      if (!message || message.type !== MESSAGE_TYPES.INLINE_TRIGGER) {
        return false;
      }

      var extensionId = typeof getExtensionId === 'function' ? getExtensionId() : '';
      if (!isValidTriggerSender(sender, extensionId)) {
        sendResponse({
          ok: false,
          code: 'INVALID_SENDER',
          error: 'Inline trigger rejected from untrusted sender.',
        });
        return false;
      }

      handleInlineTrigger(message).then(
        function (result) {
          sendResponse(result);
        },
        function () {
          sendResponse({
            ok: false,
            code: 'API_ERROR',
            error: 'Unexpected error while opening NextWrite inline preview.',
          });
        }
      );

      return true;
    }

    return Object.freeze({
      handleInlineTrigger: handleInlineTrigger,
      onRuntimeMessage: onRuntimeMessage,
      cancelActiveRequest: cancelActiveRequest,
      getActiveRequestId: function () {
        return session.activeRequestId;
      },
    });
  }

  var namespace = globalObj.NextWrite = globalObj.NextWrite || {};
  namespace.content = Object.freeze({
    MESSAGE_TYPES: MESSAGE_TYPES,
    createContentController: createContentController,
    isValidTriggerSender: isValidTriggerSender,
  });

  // Register the runtime listener at most once per page context to prevent
  // duplicate handlers across repeated on-demand script injections.
  if (
    !namespace.__contentListenerRegistered &&
    globalObj.chrome &&
    globalObj.chrome.runtime &&
    globalObj.chrome.runtime.onMessage &&
    typeof globalObj.chrome.runtime.onMessage.addListener === 'function' &&
    namespace.domAdapter &&
    namespace.overlay
  ) {
    var nav = globalObj.navigator;
    var controller = createContentController({
      domAdapter: namespace.domAdapter,
      overlay: namespace.overlay,
      sendMessage: function (msg) {
        return globalObj.chrome.runtime.sendMessage(msg);
      },
      getExtensionId: function () {
        return globalObj.chrome.runtime.id;
      },
      writeClipboard:
        nav && nav.clipboard && typeof nav.clipboard.writeText === 'function'
          ? function (text) {
              return nav.clipboard.writeText(text);
            }
          : undefined,
      document: globalObj.document,
      window: globalObj,
    });

    globalObj.chrome.runtime.onMessage.addListener(controller.onRuntimeMessage);
    namespace.__contentListenerRegistered = true;
    namespace.__contentController = controller;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
