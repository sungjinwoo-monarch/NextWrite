import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ERROR_CODES,
  LIMITS,
  OPENROUTER_API_URL,
  WRITING_ACTIONS,
} from '../../extension/shared/constants.js';
import { MESSAGE_TYPES } from '../../extension/shared/messages.js';
import { transformText } from '../../extension/background/openrouter-client.js';
import { createMessageHandler } from '../../extension/background/service-worker.js';

const FAKE_KEY = 'sk-or-v1-secret-test-key-should-never-leak';
const FAKE_MODEL = 'vendor/example-model';
const FAKE_USER_TEXT = 'Private user draft containing sensitive wording.';
const EXT_ID = 'abcdefghijklmnopabcdefghijklmnop';

function makeSettings(overrides = {}) {
  return async () => ({
    apiKey: FAKE_KEY,
    modelId: FAKE_MODEL,
    defaultTone: 'professional',
    ...overrides,
  });
}

function makeResponse({ status = 200, body = '', headers = {} }) {
  const normalizedHeaders = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return normalizedHeaders.get(name.toLowerCase()) ?? null;
      },
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

function assertNoSensitiveLeak(result) {
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes(FAKE_KEY), 'API key leaked in result');
  assert.ok(!serialized.includes(FAKE_USER_TEXT), 'User text leaked in result');
  assert.ok(!serialized.includes('raw-provider-secret'), 'Raw upstream error leaked');
}

describe('openrouter-client configuration and input checks', () => {
  it('returns MISSING_API_KEY without calling fetch', async () => {
    let called = false;
    const res = await transformText(
      { action: WRITING_ACTIONS.GRAMMAR, text: 'Test text.' },
      {
        getSettingsImpl: makeSettings({ apiKey: '' }),
        fetchImpl: async () => {
          called = true;
          throw new Error('should not be called');
        },
      }
    );
    assert.equal(called, false);
    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.MISSING_API_KEY);
  });

  it('returns MISSING_MODEL without calling fetch', async () => {
    let called = false;
    const res = await transformText(
      { action: WRITING_ACTIONS.REWRITE, text: 'Test text.' },
      {
        getSettingsImpl: makeSettings({ modelId: '   ' }),
        fetchImpl: async () => {
          called = true;
          throw new Error('should not be called');
        },
      }
    );
    assert.equal(called, false);
    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.MISSING_MODEL);
  });

  it('rejects empty and oversized input before reading storage or calling fetch', async () => {
    let called = false;
    const emptyRes = await transformText(
      { action: WRITING_ACTIONS.GRAMMAR, text: '   ' },
      {
        getSettingsImpl: makeSettings(),
        fetchImpl: async () => {
          called = true;
          return makeResponse({ body: '{}' });
        },
      }
    );
    assert.equal(emptyRes.code, ERROR_CODES.INPUT_EMPTY);

    const overRes = await transformText(
      { action: WRITING_ACTIONS.SHORTEN, text: 'x'.repeat(LIMITS.MAX_INPUT_CHARS + 1) },
      {
        getSettingsImpl: makeSettings(),
        fetchImpl: async () => {
          called = true;
          return makeResponse({ body: '{}' });
        },
      }
    );
    assert.equal(overRes.code, ERROR_CODES.INPUT_TOO_LARGE);
    assert.equal(called, false);
  });
});

describe('openrouter-client HTTP and response handling', () => {
  it('sends minimal privacy-safe request and returns validated completion text', async () => {
    let capturedUrl;
    let capturedOptions;

    const res = await transformText(
      { action: WRITING_ACTIONS.GRAMMAR, text: 'This are good.' },
      {
        boundary: 'unit_test_b1',
        getSettingsImpl: makeSettings(),
        fetchImpl: async (url, options) => {
          capturedUrl = url;
          capturedOptions = options;
          return makeResponse({
            status: 200,
            body: {
              choices: [{ message: { content: '  This is good.  ' } }],
            },
          });
        },
      }
    );

    assert.equal(capturedUrl, OPENROUTER_API_URL);
    assert.equal(capturedOptions.method, 'POST');
    assert.equal(capturedOptions.headers.Authorization, `Bearer ${FAKE_KEY}`);
    assert.equal(capturedOptions.headers['Content-Type'], 'application/json');
    assert.equal(capturedOptions.headers['HTTP-Referer'], undefined);

    const parsedBody = JSON.parse(capturedOptions.body);
    assert.equal(parsedBody.model, FAKE_MODEL);
    assert.equal(parsedBody.messages.length, 2);

    assert.deepEqual(res, {
      ok: true,
      text: 'This is good.',
      model: FAKE_MODEL,
    });
  });

  it('maps 401, 402, 403, 429, 404, 400, and 5xx without leaking upstream data', async () => {
    const cases = [
      { status: 401, code: ERROR_CODES.UNAUTHORIZED },
      { status: 402, code: ERROR_CODES.INSUFFICIENT_CREDITS },
      { status: 403, code: ERROR_CODES.FORBIDDEN },
      { status: 429, code: ERROR_CODES.RATE_LIMITED, headers: { 'retry-after': '12' } },
      { status: 404, code: ERROR_CODES.API_ERROR },
      { status: 400, code: ERROR_CODES.API_ERROR },
      { status: 500, code: ERROR_CODES.SERVER_ERROR },
      { status: 503, code: ERROR_CODES.SERVER_ERROR },
    ];

    for (const tc of cases) {
      const res = await transformText(
        { action: WRITING_ACTIONS.REWRITE, text: FAKE_USER_TEXT },
        {
          getSettingsImpl: makeSettings(),
          fetchImpl: async () =>
            makeResponse({
              status: tc.status,
              headers: tc.headers,
              body: {
                error: {
                  message: `raw-provider-secret ${FAKE_KEY} ${FAKE_USER_TEXT}`,
                },
              },
            }),
        }
      );

      assert.equal(res.ok, false);
      assert.equal(res.code, tc.code);
      assert.equal(res.status, tc.status);
      if (tc.status === 429) {
        assert.equal(res.retryAfterSeconds, 12);
      }
      assertNoSensitiveLeak(res);
    }
  });

  it('handles network failures cleanly without leaking error text', async () => {
    const res = await transformText(
      { action: WRITING_ACTIONS.GRAMMAR, text: FAKE_USER_TEXT },
      {
        getSettingsImpl: makeSettings(),
        fetchImpl: async () => {
          throw new TypeError(`fetch failed: ${FAKE_KEY} raw-provider-secret`);
        },
      }
    );

    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.NETWORK_ERROR);
    assertNoSensitiveLeak(res);
  });

  it('aborts requests that exceed timeout', async () => {
    const res = await transformText(
      { action: WRITING_ACTIONS.EXPAND, text: FAKE_USER_TEXT },
      {
        timeoutMs: 25,
        getSettingsImpl: makeSettings(),
        fetchImpl: (_url, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          }),
      }
    );

    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.REQUEST_TIMEOUT);
    assertNoSensitiveLeak(res);
  });

  it('supports caller cancellation via AbortSignal', async () => {
    const preAborted = new AbortController();
    preAborted.abort();

    const earlyRes = await transformText(
      { action: WRITING_ACTIONS.GRAMMAR, text: 'Test.' },
      {
        signal: preAborted.signal,
        getSettingsImpl: makeSettings(),
        fetchImpl: async () => {
          throw new Error('should not be called');
        },
      }
    );
    assert.equal(earlyRes.ok, false);
    assert.equal(earlyRes.code, ERROR_CODES.REQUEST_CANCELLED);

    const activeController = new AbortController();
    const midFlightPromise = transformText(
      { action: WRITING_ACTIONS.GRAMMAR, text: 'Test.' },
      {
        signal: activeController.signal,
        getSettingsImpl: makeSettings(),
        fetchImpl: (_url, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          }),
      }
    );

    activeController.abort();
    const midRes = await midFlightPromise;
    assert.equal(midRes.ok, false);
    assert.equal(midRes.code, ERROR_CODES.REQUEST_CANCELLED);
  });

  it('rejects malformed JSON, empty bodies, and invalid AI response shapes', async () => {
    const badBodies = [
      '',
      '   ',
      '{not-json',
      'null',
      '[]',
      JSON.stringify({ choices: [] }),
      JSON.stringify({ choices: [null] }),
      JSON.stringify({ choices: [{}] }),
      JSON.stringify({ choices: [{ message: {} }] }),
      JSON.stringify({ choices: [{ message: { content: '   ' } }] }),
      JSON.stringify({ choices: [{ message: { content: 12345 } }] }),
      JSON.stringify({ choices: [{ message: { content: ['array'] } }] }),
      JSON.stringify({ choices: [{ message: { content: 'z'.repeat(LIMITS.MAX_OUTPUT_CHARS + 1) } }] }),
      JSON.stringify({ error: { message: `raw-provider-secret ${FAKE_KEY}` } }),
    ];

    for (const body of badBodies) {
      const res = await transformText(
        { action: WRITING_ACTIONS.GRAMMAR, text: FAKE_USER_TEXT },
        {
          getSettingsImpl: makeSettings(),
          fetchImpl: async () => makeResponse({ status: 200, body }),
        }
      );
      assert.equal(res.ok, false, `Expected failure for body: ${body.slice(0, 40)}`);
      assertNoSensitiveLeak(res);
    }
  });
});

describe('service-worker message handler', () => {
  const validSender = {
    id: EXT_ID,
    url: `chrome-extension://${EXT_ID}/popup/popup.html`,
  };

  function invokeHandler(handler, message, sender = validSender) {
    return new Promise((resolve) => {
      handler(message, sender, (response) => resolve(response));
    });
  }

  it('rejects untrusted and content-script senders', async () => {
    const handler = createMessageHandler({ getExtensionId: () => EXT_ID });

    const externalRes = await invokeHandler(
      handler,
      { type: MESSAGE_TYPES.GET_STATUS },
      { id: 'other-id', url: 'https://example.com' }
    );
    assert.equal(externalRes.code, ERROR_CODES.INVALID_SENDER);

    const contentScriptRes = await invokeHandler(
      handler,
      { type: MESSAGE_TYPES.GET_STATUS },
      { id: EXT_ID, tab: { id: 7 }, url: 'https://example.com' }
    );
    assert.equal(contentScriptRes.code, ERROR_CODES.INVALID_SENDER);
  });

  it('returns only non-sensitive metadata for GET_STATUS', async () => {
    const handler = createMessageHandler({
      getExtensionId: () => EXT_ID,
      getSettingsImpl: makeSettings(),
    });

    const res = await invokeHandler(handler, { type: MESSAGE_TYPES.GET_STATUS });
    assert.equal(res.ok, true);
    assert.equal(res.hasApiKey, true);
    assert.equal(res.hasModel, true);
    assert.equal('apiKey' in res, false);
    assert.ok(!JSON.stringify(res).includes(FAKE_KEY));
  });

  it('routes TRANSFORM_TEXT and supports cancelling an active requestId', async () => {
    let aborted = false;
    const handler = createMessageHandler({
      getExtensionId: () => EXT_ID,
      transformTextImpl: (_input, options) =>
        new Promise((resolve) => {
          options.signal.addEventListener('abort', () => {
            aborted = true;
            resolve({ ok: false, code: ERROR_CODES.REQUEST_CANCELLED, error: 'Request was cancelled.' });
          });
        }),
    });

    const transformPromise = invokeHandler(handler, {
      type: MESSAGE_TYPES.TRANSFORM_TEXT,
      payload: {
        action: WRITING_ACTIONS.REWRITE,
        text: 'Draft text.',
        requestId: 'req-cancel-1',
      },
    });

    const cancelRes = await invokeHandler(handler, {
      type: MESSAGE_TYPES.CANCEL_REQUEST,
      requestId: 'req-cancel-1',
    });
    assert.deepEqual(cancelRes, { ok: true, cancelled: true });

    const transformRes = await transformPromise;
    assert.equal(aborted, true);
    assert.equal(transformRes.ok, false);
    assert.equal(transformRes.code, ERROR_CODES.REQUEST_CANCELLED);
  });
});
