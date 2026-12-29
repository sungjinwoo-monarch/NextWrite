import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_MODEL,
  DEFAULT_TONE,
  ERROR_CODES,
  LIMITS,
  STORAGE_KEYS,
  TONE_PRESETS,
} from '../../extension/shared/constants.js';
import {
  TONE_OPTIONS,
  validateApiKeyInput,
  validateModelId,
  validateSettingsForm,
  validateTone,
} from '../../extension/shared/settings.js';
import {
  clearApiKey,
  getSettings,
  saveSettings,
} from '../../extension/shared/storage.js';

function createLocalStorageMock(initialData = {}) {
  const store = new Map(Object.entries(initialData));

  return {
    store,
    api: {
      storage: {
        local: {
          async get(keys) {
            const list = Array.isArray(keys) ? keys : [keys];
            const out = {};
            for (const key of list) {
              if (store.has(key)) {
                out[key] = store.get(key);
              }
            }
            return out;
          },
          async set(items) {
            for (const [key, value] of Object.entries(items)) {
              store.set(key, value);
            }
          },
          async remove(keys) {
            const list = Array.isArray(keys) ? keys : [keys];
            for (const key of list) {
              store.delete(key);
            }
          },
        },
        get sync() {
          throw new Error('chrome.storage.sync must never be accessed.');
        },
      },
    },
  };
}

describe('settings validation', () => {
  it('keeps TONE_OPTIONS aligned with TONE_PRESETS', () => {
    const optionValues = TONE_OPTIONS.map((item) => item.value);
    assert.deepEqual(new Set(optionValues), new Set(TONE_PRESETS));
    assert.deepEqual(
      TONE_OPTIONS.map((item) => item.label),
      ['Professional', 'Casual', 'Friendly', 'Formal', 'Concise']
    );
  });

  it('validates API key input without exposing values in errors', () => {
    assert.deepEqual(validateApiKeyInput(''), { ok: true, value: '' });
    assert.deepEqual(validateApiKeyInput('   '), { ok: true, value: '' });

    const valid = validateApiKeyInput('  sk-or-v1-test-key-123  ');
    assert.equal(valid.ok, true);
    assert.equal(valid.value, 'sk-or-v1-test-key-123');

    const withSpace = validateApiKeyInput('sk-or key with space');
    assert.equal(withSpace.ok, false);
    assert.equal(withSpace.code, ERROR_CODES.INVALID_API_KEY);
    assert.ok(!withSpace.error.includes('sk-or'));

    const withNewline = validateApiKeyInput('sk-or\nkey');
    assert.equal(withNewline.ok, false);
    assert.equal(withNewline.code, ERROR_CODES.INVALID_API_KEY);

    const tooLong = validateApiKeyInput('k'.repeat(LIMITS.MAX_API_KEY_CHARS + 1));
    assert.equal(tooLong.ok, false);
    assert.equal(tooLong.code, ERROR_CODES.INVALID_API_KEY);

    const nonString = validateApiKeyInput(12345);
    assert.equal(nonString.ok, false);
    assert.equal(nonString.code, ERROR_CODES.INVALID_API_KEY);
  });

  it('allows empty model ID and validates non-empty OpenRouter model IDs', () => {
    assert.deepEqual(validateModelId(''), { ok: true, value: '' });
    assert.deepEqual(validateModelId('   '), { ok: true, value: '' });

    for (const model of [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-sonnet',
      'meta-llama/llama-3.1-8b-instruct',
      'vendor/model_name-1.2+beta:variant',
    ]) {
      const res = validateModelId(`  ${model}  `);
      assert.equal(res.ok, true);
      assert.equal(res.value, model);
    }

    for (const invalid of [
      'https://openrouter.ai/api/v1/chat/completions',
      'invalid model name',
      '/leading-slash',
      'model<script>',
      'm'.repeat(LIMITS.MAX_MODEL_ID_CHARS + 1),
    ]) {
      const res = validateModelId(invalid);
      assert.equal(res.ok, false);
      assert.equal(res.code, ERROR_CODES.INVALID_MODEL_ID);
    }
  });

  it('validates default tone presets', () => {
    for (const tone of TONE_PRESETS) {
      assert.deepEqual(validateTone(tone), { ok: true, value: tone });
    }
    assert.equal(validateTone('').code, ERROR_CODES.INVALID_TONE);
    assert.equal(validateTone('sarcastic').code, ERROR_CODES.INVALID_TONE);
    assert.equal(validateTone(null).code, ERROR_CODES.INVALID_TONE);
  });

  it('omits blank API key from updates to prevent accidental loss', () => {
    const res = validateSettingsForm({
      apiKey: '',
      modelId: 'vendor/example-model',
      defaultTone: 'formal',
    });
    assert.equal(res.ok, true);
    assert.equal('apiKey' in res.updates, false);
    assert.deepEqual(res.updates, {
      modelId: 'vendor/example-model',
      defaultTone: 'formal',
    });
    assert.deepEqual(res.errors, {});
  });

  it('returns field-level errors for invalid form inputs', () => {
    const res = validateSettingsForm({
      apiKey: 'bad key',
      modelId: 'bad model',
      defaultTone: 'invalid',
    });
    assert.equal(res.ok, false);
    assert.ok(res.errors.apiKey);
    assert.ok(res.errors.modelId);
    assert.ok(res.errors.defaultTone);
  });
});

describe('storage integration (chrome.storage.local)', () => {
  let mock;

  beforeEach(() => {
    mock = createLocalStorageMock();
    globalThis.chrome = mock.api;
  });

  it('returns defaults when storage is empty', async () => {
    const settings = await getSettings();
    assert.deepEqual(settings, {
      apiKey: '',
      modelId: DEFAULT_MODEL,
      defaultTone: DEFAULT_TONE,
    });
  });

  it('saves and restores all settings (simulated page reload)', async () => {
    await saveSettings({
      apiKey: '  sk-or-v1-sample  ',
      modelId: '  vendor/sample-model  ',
      defaultTone: 'friendly',
    });

    const reloaded = await getSettings();
    assert.deepEqual(reloaded, {
      apiKey: 'sk-or-v1-sample',
      modelId: 'vendor/sample-model',
      defaultTone: 'friendly',
    });
  });

  it('keeps existing settings intact when only one setting is changed', async () => {
    await saveSettings({
      apiKey: 'sk-or-v1-keep-me',
      modelId: 'vendor/initial-model',
      defaultTone: 'professional',
    });

    // Change only tone
    await saveSettings({ defaultTone: 'concise' });
    assert.deepEqual(await getSettings(), {
      apiKey: 'sk-or-v1-keep-me',
      modelId: 'vendor/initial-model',
      defaultTone: 'concise',
    });

    // Change only model ID (including clearing it to empty string)
    await saveSettings({ modelId: '' });
    assert.deepEqual(await getSettings(), {
      apiKey: 'sk-or-v1-keep-me',
      modelId: '',
      defaultTone: 'concise',
    });

    // Submit form with blank API key (must preserve existing key)
    const formCheck = validateSettingsForm({
      apiKey: '',
      modelId: 'vendor/new-model',
      defaultTone: 'formal',
    });
    assert.equal(formCheck.ok, true);
    await saveSettings(formCheck.updates);

    assert.deepEqual(await getSettings(), {
      apiKey: 'sk-or-v1-keep-me',
      modelId: 'vendor/new-model',
      defaultTone: 'formal',
    });
  });

  it('clears only the API key without removing model ID or tone', async () => {
    await saveSettings({
      apiKey: 'sk-or-v1-to-clear',
      modelId: 'vendor/saved-model',
      defaultTone: 'casual',
    });

    await clearApiKey();

    assert.equal(mock.store.has(STORAGE_KEYS.API_KEY), false);
    assert.deepEqual(await getSettings(), {
      apiKey: '',
      modelId: 'vendor/saved-model',
      defaultTone: 'casual',
    });
  });

  it('falls back safely when stored values are corrupted', async () => {
    mock.store.set(STORAGE_KEYS.API_KEY, 42);
    mock.store.set(STORAGE_KEYS.MODEL_ID, { nested: true });
    mock.store.set(STORAGE_KEYS.DEFAULT_TONE, null);

    assert.deepEqual(await getSettings(), {
      apiKey: '',
      modelId: DEFAULT_MODEL,
      defaultTone: DEFAULT_TONE,
    });
  });

  it('never writes to chrome.storage.sync', async () => {
    await saveSettings({
      apiKey: 'sk-or-v1-local-only',
      modelId: 'vendor/model',
      defaultTone: 'professional',
    });
    assert.equal(mock.store.get(STORAGE_KEYS.API_KEY), 'sk-or-v1-local-only');
  });
});
