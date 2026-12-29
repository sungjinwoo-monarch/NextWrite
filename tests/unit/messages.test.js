import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_MODEL,
  ERROR_CODES,
  LIMITS,
  WRITING_ACTIONS,
} from '../../extension/shared/constants.js';
import {
  MESSAGE_TYPES,
  SENDER_SCOPES,
  getUtf8ByteLength,
  validateMessage,
  validateSender,
  validateTextSize,
} from '../../extension/shared/messages.js';

const EXT_ID = 'abcdefghijklmnopabcdefghijklmnop';

describe('constants', () => {
  it('does not hardcode a default free model', () => {
    assert.equal(DEFAULT_MODEL, '');
  });
});

describe('validateSender', () => {
  it('accepts matching extension ID from an extension page', () => {
    const sender = {
      id: EXT_ID,
      url: `chrome-extension://${EXT_ID}/popup/popup.html`,
    };
    const res = validateSender(sender, EXT_ID, SENDER_SCOPES.EXTENSION_ONLY);
    assert.equal(res.ok, true);
  });

  it('rejects a content-script sender for extension-only messages', () => {
    const sender = {
      id: EXT_ID,
      tab: { id: 1 },
      url: 'https://example.com',
    };
    const res = validateSender(sender, EXT_ID, SENDER_SCOPES.EXTENSION_ONLY);
    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.INVALID_SENDER);
  });

  it('accepts a content-script sender when extension_or_content scope is allowed', () => {
    const sender = {
      id: EXT_ID,
      tab: { id: 1 },
      url: 'https://example.com',
    };
    const res = validateSender(sender, EXT_ID, SENDER_SCOPES.EXTENSION_OR_CONTENT);
    assert.equal(res.ok, true);
  });

  it('rejects mismatched extension ID or missing sender', () => {
    assert.equal(
      validateSender({ id: 'other-extension-id' }, EXT_ID).code,
      ERROR_CODES.INVALID_SENDER
    );
    assert.equal(validateSender(null, EXT_ID).code, ERROR_CODES.INVALID_SENDER);
  });
});

describe('validateTextSize', () => {
  it('rejects non-string and whitespace-only input', () => {
    assert.equal(validateTextSize(123).code, ERROR_CODES.INVALID_MESSAGE);
    assert.equal(validateTextSize('   \n\t ').code, ERROR_CODES.INPUT_EMPTY);
  });

  it('accepts text at the character limit and rejects over limit', () => {
    const atLimit = 'a'.repeat(LIMITS.MAX_INPUT_CHARS);
    const overLimit = 'a'.repeat(LIMITS.MAX_INPUT_CHARS + 1);

    assert.equal(validateTextSize(atLimit).ok, true);
    assert.equal(validateTextSize(overLimit).code, ERROR_CODES.INPUT_TOO_LARGE);
  });

  it('enforces UTF-8 byte limits for multibyte characters', () => {
    // Each emoji is 2 UTF-16 code units but 4 UTF-8 bytes
    const text = '🙂'.repeat(20);
    assert.ok(getUtf8ByteLength(text) > text.length);

    const res = validateTextSize(text, { maxChars: 100, maxBytes: 40 });
    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.PAYLOAD_TOO_LARGE);
  });
});

describe('validateMessage', () => {
  it('accepts valid transform requests', () => {
    const res = validateMessage({
      type: MESSAGE_TYPES.TRANSFORM_TEXT,
      payload: {
        action: WRITING_ACTIONS.GRAMMAR,
        text: 'This are a test.',
        requestId: 'req-1',
      },
    });
    assert.equal(res.ok, true);
  });

  it('requires a valid tone preset only for tone action', () => {
    const missingTone = validateMessage({
      type: MESSAGE_TYPES.TRANSFORM_TEXT,
      payload: { action: WRITING_ACTIONS.TONE, text: 'Hello world.' },
    });
    assert.equal(missingTone.code, ERROR_CODES.INVALID_MESSAGE);

    const validTone = validateMessage({
      type: MESSAGE_TYPES.TRANSFORM_TEXT,
      payload: {
        action: WRITING_ACTIONS.TONE,
        text: 'Hello world.',
        tone: 'professional',
      },
    });
    assert.equal(validTone.ok, true);

    const extraTone = validateMessage({
      type: MESSAGE_TYPES.TRANSFORM_TEXT,
      payload: {
        action: WRITING_ACTIONS.SHORTEN,
        text: 'Hello world.',
        tone: 'casual',
      },
    });
    assert.equal(extraTone.code, ERROR_CODES.INVALID_MESSAGE);
  });

  it('rejects malformed objects, unknown types, and oversized payloads', () => {
    assert.equal(validateMessage(null).code, ERROR_CODES.INVALID_MESSAGE);
    assert.equal(validateMessage([]).code, ERROR_CODES.INVALID_MESSAGE);
    assert.equal(validateMessage({ type: 'unknown' }).code, ERROR_CODES.INVALID_MESSAGE);

    const oversized = validateMessage({
      type: MESSAGE_TYPES.TRANSFORM_TEXT,
      payload: {
        action: WRITING_ACTIONS.REWRITE,
        text: 'x'.repeat(LIMITS.MAX_INPUT_CHARS),
        extra: 'y'.repeat(LIMITS.MAX_PAYLOAD_BYTES),
      },
    });
    assert.equal(oversized.code, ERROR_CODES.PAYLOAD_TOO_LARGE);
  });

  it('validates cancel and status messages strictly', () => {
    assert.equal(
      validateMessage({ type: MESSAGE_TYPES.GET_STATUS }).ok,
      true
    );
    assert.equal(
      validateMessage({ type: MESSAGE_TYPES.GET_STATUS, extra: true }).code,
      ERROR_CODES.INVALID_MESSAGE
    );
    assert.equal(
      validateMessage({ type: MESSAGE_TYPES.CANCEL_REQUEST, requestId: 'req-42' }).ok,
      true
    );
    assert.equal(
      validateMessage({ type: MESSAGE_TYPES.CANCEL_REQUEST, requestId: '' }).code,
      ERROR_CODES.INVALID_MESSAGE
    );
  });
});
