import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

import {
  ERROR_CODES,
  LIMITS,
  WRITING_ACTIONS,
} from '../../extension/shared/constants.js';
import {
  MESSAGE_TYPES,
  SENDER_SCOPES,
  validateSender,
} from '../../extension/shared/messages.js';
import {
  COMMAND_NAMES,
  CONTENT_SCRIPT_FILES,
  CONTEXT_MENU_IDS,
  TRIGGER_SOURCES,
  createCommandHandler,
  createContextMenuClickHandler,
  createInlineTrigger,
} from '../../extension/background/browser-integration.js';
import { createMessageHandler } from '../../extension/background/service-worker.js';

const EXT_ID = 'abcdefghijklmnopabcdefghijklmnop';
const CONTENT_PATH = resolve(import.meta.dirname, '../../extension/content/content.js');
const CONTENT_SOURCE = readFileSync(CONTENT_PATH, 'utf8');

function createMockOverlayApi() {
  const created = [];
  const api = {
    created,
    createOverlay(opts) {
      const state = {
        status: 'idle',
        originalText: opts.originalText || '',
        improvedText: opts.improvedText || '',
        canReplace: opts.canReplace !== false,
        errorMessage: '',
        destroyed: false,
        feedback: null,
        loadingMessage: '',
      };

      const instance = {
        opts,
        state,
        setLoading(msg) {
          state.status = 'loading';
          state.loadingMessage = msg || 'Improving text...';
          state.feedback = null;
        },
        setResult(text) {
          state.status = 'ready';
          state.improvedText = text;
          state.errorMessage = '';
        },
        setError(msg) {
          state.status = 'error';
          state.improvedText = '';
          state.errorMessage = msg;
          state.feedback = { kind: 'error', message: msg };
        },
        setFeedback(kind, message) {
          state.feedback = kind ? { kind, message } : null;
        },
        setCanReplace(val) {
          state.canReplace = Boolean(val);
        },
        getState() {
          return { ...state };
        },
        destroy() {
          if (state.destroyed) {
            return;
          }
          state.destroyed = true;
          if (typeof opts.onDestroy === 'function') {
            opts.onDestroy();
          }
        },
        clickAccept() {
          if (state.canReplace && state.status !== 'loading' && state.improvedText) {
            opts.onAccept?.(state.improvedText);
          }
        },
        clickCopy() {
          if (state.status !== 'loading' && state.improvedText) {
            opts.onCopy?.(state.improvedText);
          }
        },
        clickRetry() {
          if (state.status !== 'loading') {
            opts.onRetry?.();
          }
        },
        clickDiscard() {
          opts.onDiscard?.();
          instance.destroy();
        },
      };

      created.push(instance);
      return instance;
    },
  };
  return api;
}

function loadContentScript({ domAdapter, overlay, chromeMock, navigatorMock }) {
  const sandbox = {
    globalThis: null,
    TextEncoder,
    chrome: chromeMock,
    navigator: navigatorMock,
    document: {},
    NextWrite: { domAdapter, overlay },
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(CONTENT_SOURCE, sandbox, { filename: 'content.js' });
  return sandbox;
}

describe('on-demand injection and browser trigger routing', () => {
  it('injects dom-adapter, overlay, and content scripts in exact order without credentials', async () => {
    const calls = [];
    const trigger = createInlineTrigger({
      scriptingApi: {
        async executeScript(details) {
          calls.push(['executeScript', details]);
          return [];
        },
      },
      tabsApi: {
        async sendMessage(tabId, message) {
          calls.push(['sendMessage', tabId, message]);
          return { ok: true };
        },
      },
    });

    const menuHandler = createContextMenuClickHandler({ onTrigger: trigger });
    const res = await menuHandler(
      { menuItemId: `${CONTEXT_MENU_IDS.TONE_PREFIX}professional` },
      { id: 12, url: 'https://example.com/editor' }
    );

    assert.deepEqual(res, { ok: true });
    assert.deepEqual(CONTENT_SCRIPT_FILES, [
      'content/dom-adapter.js',
      'content/overlay.js',
      'content/content.js',
    ]);
    assert.deepEqual(calls[0], [
      'executeScript',
      {
        target: { tabId: 12 },
        files: ['content/dom-adapter.js', 'content/overlay.js', 'content/content.js'],
      },
    ]);
    assert.deepEqual(calls[1], [
      'sendMessage',
      12,
      {
        type: MESSAGE_TYPES.INLINE_TRIGGER,
        payload: {
          action: WRITING_ACTIONS.TONE,
          tone: 'professional',
          source: TRIGGER_SOURCES.CONTEXT_MENU,
        },
      },
    ]);
  });

  it('routes Ctrl+Shift+Y shortcut through createInlineTrigger and suppresses duplicate in-flight injections', async () => {
    let resolveInject;
    let injectCount = 0;

    const trigger = createInlineTrigger({
      scriptingApi: {
        executeScript() {
          injectCount += 1;
          return new Promise((resolve) => {
            resolveInject = resolve;
          });
        },
      },
      tabsApi: {
        async sendMessage() {
          return { ok: true };
        },
      },
    });

    const commandHandler = createCommandHandler({
      onTrigger: trigger,
      getSettingsImpl: async () => ({
        apiKey: 'secret-key-never-sent',
        modelId: 'vendor/model',
        defaultTone: 'concise',
      }),
    });

    const first = commandHandler(COMMAND_NAMES.OPEN_INLINE, {
      id: 7,
      url: 'https://example.com',
    });
    const duplicate = await commandHandler(COMMAND_NAMES.OPEN_INLINE, {
      id: 7,
      url: 'https://example.com',
    });
    assert.deepEqual(duplicate, { ok: false, ignored: true });
    assert.equal(injectCount, 1);

    resolveInject([]);
    assert.deepEqual(await first, { ok: true });
  });

  it('rejects restricted URLs and handles executeScript failure safely', async () => {
    let injected = false;
    const trigger = createInlineTrigger({
      scriptingApi: {
        async executeScript() {
          injected = true;
          throw new Error('Cannot access chrome:// URL');
        },
      },
      tabsApi: {
        async sendMessage() {
          return { ok: true };
        },
      },
    });

    const menuHandler = createContextMenuClickHandler({ onTrigger: trigger });
    const chromeUrl = await menuHandler(
      { menuItemId: CONTEXT_MENU_IDS.GRAMMAR },
      { id: 1, url: 'chrome://settings' }
    );
    assert.equal(chromeUrl.ok, false);
    assert.equal(chromeUrl.code, ERROR_CODES.INVALID_MESSAGE);
    assert.equal(injected, false);

    const failInject = await trigger({
      tabId: 1,
      action: WRITING_ACTIONS.GRAMMAR,
      source: TRIGGER_SOURCES.CONTEXT_MENU,
    });
    assert.equal(failInject.ok, false);
    assert.equal(failInject.code, ERROR_CODES.API_ERROR);
  });
});

describe('service-worker tightened sender authorization', () => {
  const popupSender = { id: EXT_ID, url: `chrome-extension://${EXT_ID}/popup/popup.html` };
  const optionsSender = { id: EXT_ID, url: `chrome-extension://${EXT_ID}/options/options.html` };
  const contentSenderTab1 = { id: EXT_ID, tab: { id: 1 }, url: 'https://example.com/a' };
  const contentSenderTab2 = { id: EXT_ID, tab: { id: 2 }, url: 'https://example.com/b' };

  function call(handler, message, sender) {
    return new Promise((resolve) => handler(message, sender, resolve));
  }

  it('validates sender context strictly for extension pages and content scripts', () => {
    assert.equal(validateSender(popupSender, EXT_ID, SENDER_SCOPES.EXTENSION_ONLY).ok, true);
    assert.equal(validateSender(optionsSender, EXT_ID, SENDER_SCOPES.EXTENSION_ONLY).ok, true);
    assert.equal(validateSender(contentSenderTab1, EXT_ID, SENDER_SCOPES.EXTENSION_ONLY).ok, false);
    assert.equal(validateSender(contentSenderTab1, EXT_ID, SENDER_SCOPES.EXTENSION_OR_CONTENT).ok, true);

    assert.equal(
      validateSender({ id: EXT_ID, tab: { id: -1 }, url: 'https://example.com' }, EXT_ID).code,
      ERROR_CODES.INVALID_SENDER
    );
    assert.equal(
      validateSender({ id: EXT_ID, tab: { id: 1 }, url: 'chrome://extensions' }, EXT_ID).code,
      ERROR_CODES.INVALID_SENDER
    );
    assert.equal(
      validateSender({ id: EXT_ID, url: 'https://spoofed.example.com' }, EXT_ID).code,
      ERROR_CODES.INVALID_SENDER
    );
  });

  it('allows content scripts ONLY for TRANSFORM_TEXT and CANCEL_REQUEST, rejecting GET_STATUS and INLINE_TRIGGER', async () => {
    const handler = createMessageHandler({
      getExtensionId: () => EXT_ID,
      getSettingsImpl: async () => ({
        apiKey: 'secret-key',
        modelId: 'vendor/model',
        defaultTone: 'professional',
      }),
      transformTextImpl: async () => ({ ok: true, text: 'Improved.', model: 'vendor/model' }),
    });

    assert.equal((await call(handler, { type: MESSAGE_TYPES.GET_STATUS }, popupSender)).ok, true);
    assert.equal((await call(handler, { type: MESSAGE_TYPES.GET_STATUS }, optionsSender)).ok, true);
    assert.equal(
      (await call(handler, { type: MESSAGE_TYPES.GET_STATUS }, contentSenderTab1)).code,
      ERROR_CODES.INVALID_SENDER
    );
    assert.equal(
      (
        await call(
          handler,
          { type: MESSAGE_TYPES.INLINE_TRIGGER, payload: { action: 'grammar' } },
          contentSenderTab1
        )
      ).code,
      ERROR_CODES.INVALID_MESSAGE
    );

    const transformRes = await call(
      handler,
      {
        type: MESSAGE_TYPES.TRANSFORM_TEXT,
        payload: { action: WRITING_ACTIONS.GRAMMAR, text: 'Fix me.', requestId: 'c-1' },
      },
      contentSenderTab1
    );
    assert.deepEqual(transformRes, { ok: true, text: 'Improved.', model: 'vendor/model' });
  });

  it('prevents one tab from cancelling another tab or popup in-flight request', async () => {
    let aborted = false;
    const handler = createMessageHandler({
      getExtensionId: () => EXT_ID,
      transformTextImpl: (_input, opts) =>
        new Promise((resolve) => {
          opts.signal.addEventListener('abort', () => {
            aborted = true;
            resolve({ ok: false, code: ERROR_CODES.REQUEST_CANCELLED, error: 'Cancelled.' });
          });
        }),
    });

    const tab1Promise = call(
      handler,
      {
        type: MESSAGE_TYPES.TRANSFORM_TEXT,
        payload: { action: WRITING_ACTIONS.REWRITE, text: 'Draft.', requestId: 'shared-id' },
      },
      contentSenderTab1
    );

    const crossTabCancel = await call(
      handler,
      { type: MESSAGE_TYPES.CANCEL_REQUEST, requestId: 'shared-id' },
      contentSenderTab2
    );
    assert.deepEqual(crossTabCancel, { ok: true, cancelled: false });
    assert.equal(aborted, false);

    const popupCancel = await call(
      handler,
      { type: MESSAGE_TYPES.CANCEL_REQUEST, requestId: 'shared-id' },
      popupSender
    );
    assert.deepEqual(popupCancel, { ok: true, cancelled: false });
    assert.equal(aborted, false);

    const ownerCancel = await call(
      handler,
      { type: MESSAGE_TYPES.CANCEL_REQUEST, requestId: 'shared-id' },
      contentSenderTab1
    );
    assert.deepEqual(ownerCancel, { ok: true, cancelled: true });
    assert.equal(aborted, true);
    assert.equal((await tab1Promise).code, ERROR_CODES.REQUEST_CANCELLED);
  });
});

describe('content.js coordinator lifecycle, actions, and security', () => {
  it('registers onMessage listener only once across repeated injections', () => {
    const listeners = [];
    const chromeMock = {
      runtime: {
        id: EXT_ID,
        onMessage: { addListener: (fn) => listeners.push(fn) },
        sendMessage: async () => ({ ok: true, text: 'ok' }),
      },
    };
    const sandbox = loadContentScript({
      domAdapter: { captureSelection: () => ({ ok: false }), replaceSelection: () => ({ ok: false }) },
      overlay: createMockOverlayApi(),
      chromeMock,
    });

    // Simulate re-injection into the same page context
    vm.runInNewContext(CONTENT_SOURCE, sandbox, { filename: 'content.js' });
    assert.equal(listeners.length, 1);
  });

  it('rejects INLINE_TRIGGER from untrusted extension ID or tab sender', async () => {
    const listeners = [];
    const overlay = createMockOverlayApi();
    loadContentScript({
      domAdapter: { captureSelection: () => ({ ok: true, originalText: 'Hi', canReplace: true }) },
      overlay,
      chromeMock: {
        runtime: {
          id: EXT_ID,
          onMessage: { addListener: (fn) => listeners.push(fn) },
          sendMessage: async () => ({ ok: true, text: 'Hello' }),
        },
      },
    });

    const listener = listeners[0];
    const responses = [];
    listener(
      { type: MESSAGE_TYPES.INLINE_TRIGGER, payload: { action: 'grammar' } },
      { id: 'other-ext' },
      (r) => responses.push(r)
    );
    listener(
      { type: MESSAGE_TYPES.INLINE_TRIGGER, payload: { action: 'grammar' } },
      { id: EXT_ID, tab: { id: 9 } },
      (r) => responses.push(r)
    );

    assert.equal(responses[0].code, ERROR_CODES.INVALID_SENDER);
    assert.equal(responses[1].code, ERROR_CODES.INVALID_SENDER);
    assert.equal(overlay.created.length, 0);
  });

  it('handles transform, Accept, selection loss, Copy, Discard/Cancel, Retry, and all five actions', async () => {
    const overlay = createMockOverlayApi();
    const sent = [];
    const replaced = [];
    let copied = '';
    let shouldFailReplace = false;
    let shouldFailTransform = false;
    let reqCounter = 0;

    const sandbox = loadContentScript({
      domAdapter: {},
      overlay,
      chromeMock: { runtime: { id: EXT_ID, onMessage: { addListener() {} }, sendMessage: async () => ({}) } },
    });

    const captureObj = { ok: true, kind: 'text_control', canReplace: true, originalText: 'Draft text.' };
    const controller = sandbox.NextWrite.content.createContentController({
      domAdapter: {
        captureSelection: () => captureObj,
        replaceSelection: (cap, text) => {
          if (shouldFailReplace) {
            return { ok: false, code: 'SELECTION_LOST', error: 'Original text changed.' };
          }
          replaced.push([cap.originalText, text]);
          return { ok: true, replaced: true };
        },
      },
      overlay,
      generateRequestId: () => `inline-${++reqCounter}`,
      writeClipboard: async (text) => {
        copied = text;
      },
      getExtensionId: () => EXT_ID,
      sendMessage: async (msg) => {
        sent.push(msg);
        if (msg.type === MESSAGE_TYPES.CANCEL_REQUEST) {
          return { ok: true, cancelled: true };
        }
        if (shouldFailTransform) {
          return { ok: false, code: ERROR_CODES.RATE_LIMITED, error: 'Rate limit reached.' };
        }
        return { ok: true, text: `Improved (${msg.payload.action})` };
      },
    });

    // All 5 actions
    for (const action of Object.values(WRITING_ACTIONS)) {
      const payload = action === 'tone' ? { action, tone: 'formal' } : { action };
      const res = await controller.handleInlineTrigger({
        type: MESSAGE_TYPES.INLINE_TRIGGER,
        payload,
      });
      assert.equal(res.ok, true);
    }

    const activeOverlay = overlay.created.at(-1);
    assert.equal(replaced.length, 0);

    // Copy never modifies page
    activeOverlay.clickCopy();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(copied, 'Improved (expand)');
    assert.equal(replaced.length, 0);

    // Selection loss before Accept keeps overlay open and disables Accept
    shouldFailReplace = true;
    activeOverlay.clickAccept();
    assert.equal(activeOverlay.state.destroyed, false);
    assert.equal(activeOverlay.state.canReplace, false);
    assert.equal(activeOverlay.state.feedback?.kind, 'error');

    // Successful Accept closes overlay and replaces text
    shouldFailReplace = false;
    activeOverlay.setCanReplace(true);
    activeOverlay.clickAccept();
    assert.equal(replaced.length, 1);
    assert.equal(activeOverlay.state.destroyed, true);

    // Error & Retry flow
    shouldFailTransform = true;
    await controller.handleInlineTrigger({
      type: MESSAGE_TYPES.INLINE_TRIGGER,
      payload: { action: 'grammar' },
    });
    const retryOverlay = overlay.created.at(-1);
    assert.equal(retryOverlay.state.status, 'error');
    shouldFailTransform = false;
    retryOverlay.clickRetry();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(retryOverlay.state.status, 'ready');

    // Discard cancels active request
    let resolveLate;
    const cancelCtrl = sandbox.NextWrite.content.createContentController({
      domAdapter: { captureSelection: () => captureObj, replaceSelection: () => ({ ok: true }) },
      overlay,
      generateRequestId: () => 'inline-cancel-1',
      getExtensionId: () => EXT_ID,
      sendMessage: (msg) => {
        sent.push(msg);
        if (msg.type === MESSAGE_TYPES.TRANSFORM_TEXT) {
          return new Promise((resolve) => {
            resolveLate = resolve;
          });
        }
        return Promise.resolve({ ok: true, cancelled: true });
      },
    });
    const pending = cancelCtrl.handleInlineTrigger({
      type: MESSAGE_TYPES.INLINE_TRIGGER,
      payload: { action: 'rewrite' },
    });
    await new Promise((r) => setTimeout(r, 0));
    const cancelOverlay = overlay.created.at(-1);
    cancelOverlay.clickDiscard();
    assert.equal(typeof resolveLate, 'function');
    resolveLate({ ok: true, text: 'Stale output' });
    assert.equal((await pending).stale, true);
    assert.ok(sent.some((m) => m.type === MESSAGE_TYPES.CANCEL_REQUEST && m.requestId === 'inline-cancel-1'));
  });

  it('blocks oversized selection locally and never leaks sensitive field content', async () => {
    const overlay = createMockOverlayApi();
    let sendCount = 0;

    const sandbox = loadContentScript({
      domAdapter: {},
      overlay,
      chromeMock: { runtime: { id: EXT_ID, onMessage: { addListener() {} }, sendMessage: async () => ({}) } },
    });

    const controller = sandbox.NextWrite.content.createContentController({
      domAdapter: {
        captureSelection: () => ({ ok: true, canReplace: true, originalText: 'x'.repeat(LIMITS.MAX_INPUT_CHARS + 1) }),
      },
      overlay,
      getExtensionId: () => EXT_ID,
      sendMessage: async () => {
        sendCount += 1;
        return { ok: true, text: 'never' };
      },
    });

    const tooLarge = await controller.handleInlineTrigger({
      type: MESSAGE_TYPES.INLINE_TRIGGER,
      payload: { action: 'grammar' },
    });
    assert.equal(tooLarge.ok, false);
    assert.equal(tooLarge.code, 'INPUT_TOO_LARGE');
    assert.equal(sendCount, 0);

    const sensitiveCtrl = sandbox.NextWrite.content.createContentController({
      domAdapter: {
        captureSelection: () => ({
          ok: false,
          code: 'SENSITIVE_FIELD',
          error: 'NextWrite does not interact with sensitive or ignored fields.',
        }),
      },
      overlay,
      getExtensionId: () => EXT_ID,
      sendMessage: async () => {
        sendCount += 1;
        return { ok: true, text: 'never' };
      },
    });

    const sensitiveRes = await sensitiveCtrl.handleInlineTrigger({
      type: MESSAGE_TYPES.INLINE_TRIGGER,
      payload: { action: 'grammar' },
    });
    assert.equal(sensitiveRes.ok, false);
    assert.equal(sensitiveRes.code, 'SENSITIVE_FIELD');
    assert.equal(overlay.created.at(-1).state.originalText, '');
    assert.equal(sendCount, 0);
  });

  it('handles inline clipboard unavailable/failure and rejects duplicate in-flight requestId in service worker', async () => {
    const overlay = createMockOverlayApi();
    const sandbox = loadContentScript({
      domAdapter: {},
      overlay,
      chromeMock: { runtime: { id: EXT_ID, onMessage: { addListener() {} }, sendMessage: async () => ({}) } },
    });

    const captureObj = { ok: true, kind: 'text_control', canReplace: true, originalText: 'Hello world.' };
    const noClipCtrl = sandbox.NextWrite.content.createContentController({
      domAdapter: { captureSelection: () => captureObj, replaceSelection: () => ({ ok: true }) },
      overlay,
      getExtensionId: () => EXT_ID,
      sendMessage: async () => ({ ok: true, text: 'Polished.' }),
    });
    await noClipCtrl.handleInlineTrigger({ type: MESSAGE_TYPES.INLINE_TRIGGER, payload: { action: 'grammar' } });
    const o1 = overlay.created.at(-1);
    o1.clickCopy();
    assert.equal(o1.state.feedback?.kind, 'error');

    const failClipCtrl = sandbox.NextWrite.content.createContentController({
      domAdapter: { captureSelection: () => captureObj, replaceSelection: () => ({ ok: true }) },
      overlay,
      getExtensionId: () => EXT_ID,
      writeClipboard: async () => {
        throw new Error('denied');
      },
      sendMessage: async () => ({ ok: true, text: 'Polished.' }),
    });
    await failClipCtrl.handleInlineTrigger({ type: MESSAGE_TYPES.INLINE_TRIGGER, payload: { action: 'grammar' } });
    const o2 = overlay.created.at(-1);
    o2.clickCopy();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(o2.state.feedback?.kind, 'error');

    // Duplicate active requestId rejected cleanly by service worker
    let release;
    const handler = createMessageHandler({
      getExtensionId: () => EXT_ID,
      transformTextImpl: () => new Promise((resolve) => { release = resolve; }),
    });
    const sender = { id: EXT_ID, url: `chrome-extension://${EXT_ID}/popup/popup.html` };
    const firstPromise = new Promise((resolve) =>
      handler(
        { type: MESSAGE_TYPES.TRANSFORM_TEXT, payload: { action: 'grammar', text: 'Hi.', requestId: 'dup-sw-1' } },
        sender,
        resolve
      )
    );
    const dupRes = await new Promise((resolve) =>
      handler(
        { type: MESSAGE_TYPES.TRANSFORM_TEXT, payload: { action: 'grammar', text: 'Hi.', requestId: 'dup-sw-1' } },
        sender,
        resolve
      )
    );
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.code, ERROR_CODES.INVALID_MESSAGE);
    release({ ok: true, text: 'Done.', model: 'vendor/model' });
    assert.equal((await firstPromise).ok, true);
  });
});
