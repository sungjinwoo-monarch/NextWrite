import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_VERSION,
  ERROR_CODES,
  LIMITS,
  WRITING_ACTIONS,
} from '../../extension/shared/constants.js';
import { MESSAGE_TYPES } from '../../extension/shared/messages.js';
import { createPopupController } from '../../extension/popup/popup.js';

function createFakeView(initialInput = '') {
  const snapshot = {
    version: '',
    configNotice: '',
    feedback: null,
    inputValue: initialInput,
    inputInvalid: false,
    charCountText: '',
    charCountOverLimit: false,
    action: '',
    toneVisible: false,
    toneValue: '',
    loading: false,
    resultText: '',
    focusCount: 0,
  };

  return {
    snapshot,
    view: {
      setVersion(v) {
        snapshot.version = v;
      },
      setConfigNotice(msg) {
        snapshot.configNotice = msg;
      },
      setFeedback(kind, message = '') {
        snapshot.feedback = kind ? { kind, message } : null;
      },
      setInputValue(text) {
        snapshot.inputValue = text;
      },
      getInputValue() {
        return snapshot.inputValue;
      },
      setInputInvalid(invalid) {
        snapshot.inputInvalid = invalid;
      },
      setCharCount(text, isOverLimit) {
        snapshot.charCountText = text;
        snapshot.charCountOverLimit = isOverLimit;
      },
      setAction(action) {
        snapshot.action = action;
      },
      setToneVisible(visible) {
        snapshot.toneVisible = visible;
      },
      setToneValue(tone) {
        snapshot.toneValue = tone;
      },
      getToneValue() {
        return snapshot.toneValue;
      },
      setLoading(loading) {
        snapshot.loading = loading;
      },
      setResult(text) {
        snapshot.resultText = text;
      },
      focusInput() {
        snapshot.focusCount += 1;
      },
    },
  };
}

describe('popup controller initialization and GET_STATUS', () => {
  it('loads version, default tone, and hides config notice when configured', async () => {
    const fake = createFakeView();
    const sent = [];

    const controller = createPopupController({
      view: fake.view,
      sendMessage: async (msg) => {
        sent.push(msg);
        return {
          ok: true,
          version: APP_VERSION,
          hasApiKey: true,
          hasModel: true,
          defaultTone: 'friendly',
        };
      },
    });

    await controller.init();

    assert.deepEqual(sent, [{ type: MESSAGE_TYPES.GET_STATUS }]);
    assert.equal(fake.snapshot.version, `v${APP_VERSION}`);
    assert.equal(fake.snapshot.configNotice, '');
    assert.equal(fake.snapshot.toneValue, 'friendly');
    assert.equal(fake.snapshot.action, WRITING_ACTIONS.GRAMMAR);
    assert.equal(fake.snapshot.toneVisible, false);
    assert.equal(fake.snapshot.charCountText, '0 / 6,000');
  });

  it('shows clear config notices when API key or model ID is missing', async () => {
    const cases = [
      { hasApiKey: false, hasModel: false, expected: 'API key and model ID are not configured.' },
      { hasApiKey: false, hasModel: true, expected: 'OpenRouter API key is not configured.' },
      { hasApiKey: true, hasModel: false, expected: 'No OpenRouter model ID is configured.' },
    ];

    for (const tc of cases) {
      const fake = createFakeView();
      const controller = createPopupController({
        view: fake.view,
        sendMessage: async () => ({
          ok: true,
          hasApiKey: tc.hasApiKey,
          hasModel: tc.hasModel,
          defaultTone: 'professional',
        }),
      });
      await controller.init();
      assert.equal(fake.snapshot.configNotice, tc.expected);
    }
  });

  it('reports error gracefully if GET_STATUS fails', async () => {
    const fake = createFakeView();
    const controller = createPopupController({
      view: fake.view,
      sendMessage: async () => {
        throw new Error('disconnected');
      },
    });

    await controller.init();
    assert.equal(fake.snapshot.feedback?.kind, 'error');
  });
});

describe('popup controller validation and action mappings', () => {
  it('prevents empty and oversized input submissions', async () => {
    const fake = createFakeView('   \n ');
    let sentCount = 0;

    const controller = createPopupController({
      view: fake.view,
      sendMessage: async () => {
        sentCount += 1;
        return { ok: true, text: 'ignored' };
      },
    });

    const emptyRes = await controller.submit();
    assert.equal(emptyRes.code, ERROR_CODES.INPUT_EMPTY);
    assert.equal(fake.snapshot.inputInvalid, true);
    assert.equal(sentCount, 0);

    fake.view.setInputValue('a'.repeat(LIMITS.MAX_INPUT_CHARS + 1));
    controller.handleInputChange();
    assert.equal(fake.snapshot.charCountOverLimit, true);

    const overRes = await controller.submit();
    assert.equal(overRes.code, ERROR_CODES.INPUT_TOO_LARGE);
    assert.equal(sentCount, 0);
  });

  it('maps all five writing actions and includes tone only for tone action', async () => {
    const fake = createFakeView('Draft text to transform.');
    const sentMessages = [];
    let counter = 0;

    const controller = createPopupController({
      view: fake.view,
      generateRequestId: () => `req-${++counter}`,
      sendMessage: async (msg) => {
        sentMessages.push(msg);
        return { ok: true, text: 'Transformed draft.' };
      },
    });

    for (const action of Object.values(WRITING_ACTIONS)) {
      controller.selectAction(action);
      if (action === WRITING_ACTIONS.TONE) {
        assert.equal(fake.snapshot.toneVisible, true);
        controller.selectTone('formal');
      } else {
        assert.equal(fake.snapshot.toneVisible, false);
      }

      const res = await controller.submit();
      assert.equal(res.ok, true);
    }

    assert.equal(sentMessages.length, 5);
    for (let i = 0; i < sentMessages.length; i++) {
      const msg = sentMessages[i];
      assert.equal(msg.type, MESSAGE_TYPES.TRANSFORM_TEXT);
      assert.equal(msg.payload.requestId, `req-${i + 1}`);
      assert.equal(msg.payload.text, 'Draft text to transform.');
      if (msg.payload.action === WRITING_ACTIONS.TONE) {
        assert.equal(msg.payload.tone, 'formal');
      } else {
        assert.equal('tone' in msg.payload, false);
      }
    }
  });
});

describe('popup controller results, errors, cancellation, copy, and replace', () => {
  it('renders plain-text results without modifying input and clears stale results on edit', async () => {
    const fake = createFakeView('Original draft.');
    const controller = createPopupController({
      view: fake.view,
      generateRequestId: () => 'req-ok-1',
      sendMessage: async () => ({
        ok: true,
        text: '<img src=x onerror=alert(1)> Improved.',
      }),
    });

    const res = await controller.submit();
    assert.equal(res.ok, true);
    assert.equal(fake.snapshot.resultText, '<img src=x onerror=alert(1)> Improved.');
    assert.equal(fake.snapshot.inputValue, 'Original draft.');

    fake.view.setInputValue('Original draft edited.');
    controller.handleInputChange();
    assert.equal(fake.snapshot.resultText, '');
    assert.equal(fake.snapshot.charCountText, '22 / 6,000');
  });

  it('handles structured error responses including missing config, auth, credits, rate limit, timeout, and network', async () => {
    const errors = [
      { code: ERROR_CODES.MISSING_API_KEY, error: 'Missing API key.' },
      { code: ERROR_CODES.MISSING_MODEL, error: 'Missing model.' },
      { code: ERROR_CODES.UNAUTHORIZED, error: 'Invalid key.' },
      { code: ERROR_CODES.INSUFFICIENT_CREDITS, error: 'No credits.' },
      { code: ERROR_CODES.RATE_LIMITED, error: 'Rate limited.' },
      { code: ERROR_CODES.REQUEST_TIMEOUT, error: 'Timed out.' },
      { code: ERROR_CODES.NETWORK_ERROR, error: 'Network error.' },
    ];

    for (const err of errors) {
      const fake = createFakeView('Some text.');
      const controller = createPopupController({
        view: fake.view,
        sendMessage: async () => ({ ok: false, ...err }),
      });

      const res = await controller.submit();
      assert.equal(res.ok, false);
      assert.equal(res.code, err.code);
      assert.equal(fake.snapshot.feedback?.kind, 'error');
      assert.equal(fake.snapshot.feedback?.message, err.error);
      assert.equal(fake.snapshot.loading, false);
      assert.equal(fake.snapshot.resultText, '');
      if (err.code === ERROR_CODES.MISSING_API_KEY) {
        assert.ok(fake.snapshot.configNotice.includes('API key'));
      }
      if (err.code === ERROR_CODES.MISSING_MODEL) {
        assert.ok(fake.snapshot.configNotice.includes('model'));
      }
    }
  });

  it('prevents duplicate submissions while a request is in flight', async () => {
    const fake = createFakeView('Draft text.');
    let resolveRequest;
    let callCount = 0;

    const controller = createPopupController({
      view: fake.view,
      generateRequestId: () => 'req-dup-1',
      sendMessage: () => {
        callCount += 1;
        return new Promise((resolve) => {
          resolveRequest = resolve;
        });
      },
    });

    const first = controller.submit();
    assert.equal(fake.snapshot.loading, true);

    const second = await controller.submit();
    assert.equal(second.ignored, true);
    assert.equal(callCount, 1);

    resolveRequest({ ok: true, text: 'Done.' });
    const firstRes = await first;
    assert.equal(firstRes.ok, true);
    assert.equal(fake.snapshot.loading, false);
    assert.equal(fake.snapshot.resultText, 'Done.');
  });

  it('cancels active requests and ignores stale late responses', async () => {
    const fake = createFakeView('Draft text.');
    let resolveTransform;
    const messages = [];

    const controller = createPopupController({
      view: fake.view,
      generateRequestId: () => 'req-cancel-1',
      sendMessage: (msg) => {
        messages.push(msg);
        if (msg.type === MESSAGE_TYPES.TRANSFORM_TEXT) {
          return new Promise((resolve) => {
            resolveTransform = resolve;
          });
        }
        return Promise.resolve({ ok: true, cancelled: true });
      },
    });

    const pending = controller.submit();
    assert.equal(fake.snapshot.loading, true);

    const cancelRes = await controller.cancel();
    assert.deepEqual(cancelRes, { ok: true, cancelled: true });
    assert.equal(fake.snapshot.loading, false);
    assert.equal(fake.snapshot.feedback?.kind, 'success');
    assert.deepEqual(messages[1], {
      type: MESSAGE_TYPES.CANCEL_REQUEST,
      requestId: 'req-cancel-1',
    });

    // Simulate late response arriving after cancellation
    resolveTransform({ ok: true, text: 'Stale output that must be ignored.' });
    const lateRes = await pending;
    assert.equal(lateRes.stale, true);
    assert.equal(fake.snapshot.resultText, '');
  });

  it('handles copy success, missing clipboard API, clipboard failure, and replace input', async () => {
    const fake = createFakeView('Original text.');
    let copied = '';

    const controller = createPopupController({
      view: fake.view,
      sendMessage: async () => ({ ok: true, text: 'Improved text.' }),
      writeClipboard: async (text) => {
        copied = text;
      },
    });

    await controller.submit();
    const copyOk = await controller.copyResult();
    assert.equal(copyOk.ok, true);
    assert.equal(copied, 'Improved text.');
    assert.equal(fake.snapshot.feedback?.kind, 'success');

    const replaceOk = controller.replaceInput();
    assert.equal(replaceOk.ok, true);
    assert.equal(fake.snapshot.inputValue, 'Improved text.');
    assert.equal(fake.snapshot.resultText, '');
    assert.equal(fake.snapshot.focusCount, 1);
    assert.equal(fake.snapshot.charCountText, '14 / 6,000');

    // Missing clipboard API
    const fakeNoClip = createFakeView('Text.');
    const noClipCtrl = createPopupController({
      view: fakeNoClip.view,
      sendMessage: async () => ({ ok: true, text: 'Result.' }),
    });
    await noClipCtrl.submit();
    assert.equal((await noClipCtrl.copyResult()).ok, false);
    assert.equal(fakeNoClip.snapshot.feedback?.kind, 'error');

    // Rejected clipboard write
    const fakeFailClip = createFakeView('Text.');
    const failClipCtrl = createPopupController({
      view: fakeFailClip.view,
      sendMessage: async () => ({ ok: true, text: 'Result.' }),
      writeClipboard: async () => {
        throw new Error('denied');
      },
    });
    await failClipCtrl.submit();
    assert.equal((await failClipCtrl.copyResult()).ok, false);
    assert.equal(fakeFailClip.snapshot.feedback?.kind, 'error');
  });
});
