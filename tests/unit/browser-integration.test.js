import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  ERROR_CODES,
  WRITING_ACTIONS,
} from '../../extension/shared/constants.js';
import { TONE_OPTIONS } from '../../extension/shared/settings.js';
import {
  COMMAND_NAMES,
  CONTEXT_MENU_IDS,
  TRIGGER_SOURCES,
  buildContextMenuItems,
  createCommandHandler,
  createContextMenuClickHandler,
  createContextMenuRegistrar,
  isInjectableUrl,
  parseContextMenuItemId,
} from '../../extension/background/browser-integration.js';

function createContextMenusMock({ failCreateOnId = null } = {}) {
  const items = new Map();
  const events = [];

  return {
    items,
    events,
    api: {
      removeAll(callback) {
        events.push('removeAll');
        setTimeout(() => {
          items.clear();
          callback?.();
        }, 5);
      },
      create(item, callback) {
        events.push(`create:${item.id}`);
        if (item.id === failCreateOnId) {
          throw new Error('simulated create failure');
        }
        if (items.has(item.id)) {
          throw new Error(`Cannot create item with duplicate id ${item.id}`);
        }
        items.set(item.id, item);
        callback?.();
      },
    },
  };
}

describe('manifest browser integration contract', () => {
  it('declares Ctrl+Shift+Y shortcut separately from popup and preserves minimal permissions', () => {
    const manifestPath = resolve(import.meta.dirname, '../../extension/manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual(manifest.permissions, [
      'storage',
      'activeTab',
      'scripting',
      'contextMenus',
    ]);
    assert.deepEqual(manifest.host_permissions, ['https://openrouter.ai/*']);
    assert.equal(manifest.web_accessible_resources, undefined);

    assert.equal(manifest.action.default_popup, 'popup/popup.html');
    assert.equal(manifest.commands._execute_action, undefined);
    assert.equal(
      manifest.commands[COMMAND_NAMES.OPEN_INLINE].suggested_key.default,
      'Ctrl+Shift+Y'
    );
    assert.equal(
      manifest.commands[COMMAND_NAMES.OPEN_INLINE].suggested_key.mac,
      'Command+Shift+Y'
    );
  });
});

describe('context menu definitions and parsing', () => {
  it('builds root, all five writing actions, and all tone submenu entries for selection context', () => {
    const items = buildContextMenuItems();
    const ids = items.map((item) => item.id);
    const uniqueIds = new Set(ids);

    assert.equal(uniqueIds.size, items.length, 'context menu IDs must be unique');
    assert.ok(uniqueIds.has(CONTEXT_MENU_IDS.ROOT));
    assert.ok(uniqueIds.has(CONTEXT_MENU_IDS.GRAMMAR));
    assert.ok(uniqueIds.has(CONTEXT_MENU_IDS.REWRITE));
    assert.ok(uniqueIds.has(CONTEXT_MENU_IDS.TONE));
    assert.ok(uniqueIds.has(CONTEXT_MENU_IDS.SHORTEN));
    assert.ok(uniqueIds.has(CONTEXT_MENU_IDS.EXPAND));

    for (const tone of TONE_OPTIONS) {
      assert.ok(uniqueIds.has(`${CONTEXT_MENU_IDS.TONE_PREFIX}${tone.value}`));
    }

    for (const item of items) {
      assert.deepEqual(item.contexts, ['selection']);
    }
  });

  it('parses valid action and tone IDs and rejects unknown or parent IDs', () => {
    assert.deepEqual(parseContextMenuItemId(CONTEXT_MENU_IDS.GRAMMAR), {
      action: WRITING_ACTIONS.GRAMMAR,
    });
    assert.deepEqual(parseContextMenuItemId(CONTEXT_MENU_IDS.REWRITE), {
      action: WRITING_ACTIONS.REWRITE,
    });
    assert.deepEqual(parseContextMenuItemId(CONTEXT_MENU_IDS.SHORTEN), {
      action: WRITING_ACTIONS.SHORTEN,
    });
    assert.deepEqual(parseContextMenuItemId(CONTEXT_MENU_IDS.EXPAND), {
      action: WRITING_ACTIONS.EXPAND,
    });

    for (const tone of TONE_OPTIONS) {
      assert.deepEqual(
        parseContextMenuItemId(`${CONTEXT_MENU_IDS.TONE_PREFIX}${tone.value}`),
        { action: WRITING_ACTIONS.TONE, tone: tone.value }
      );
    }

    assert.equal(parseContextMenuItemId(CONTEXT_MENU_IDS.ROOT), null);
    assert.equal(parseContextMenuItemId(CONTEXT_MENU_IDS.TONE), null);
    assert.equal(parseContextMenuItemId('nextwrite:tone:sarcastic'), null);
    assert.equal(parseContextMenuItemId('other-extension:item'), null);
    assert.equal(parseContextMenuItemId(null), null);
  });
});

describe('context menu duplicate-free registration', () => {
  it('removes existing items before creating and serializes concurrent registrations', async () => {
    const mock = createContextMenusMock();
    const register = createContextMenuRegistrar(mock.api);

    // Trigger two concurrent registrations (e.g., onInstalled + onStartup overlap)
    const [first, second] = await Promise.all([register(), register()]);
    const expectedCount = buildContextMenuItems().length;

    assert.deepEqual(first, { ok: true, count: expectedCount });
    assert.deepEqual(second, { ok: true, count: expectedCount });
    assert.equal(mock.items.size, expectedCount);
    assert.equal(mock.events[0], 'removeAll');
  });

  it('handles missing API and registration failures without throwing', async () => {
    const missing = createContextMenuRegistrar(undefined);
    const missingRes = await missing();
    assert.equal(missingRes.ok, false);

    const failingMock = createContextMenusMock({ failCreateOnId: CONTEXT_MENU_IDS.REWRITE });
    const failing = createContextMenuRegistrar(failingMock.api);
    const failRes = await failing();
    assert.equal(failRes.ok, false);
  });
});

describe('isInjectableUrl', () => {
  it('allows only http and https URLs', () => {
    assert.equal(isInjectableUrl('https://example.com/page'), true);
    assert.equal(isInjectableUrl('http://localhost:3000/test'), true);

    assert.equal(isInjectableUrl('chrome://extensions'), false);
    assert.equal(isInjectableUrl('chrome-extension://abc/popup.html'), false);
    assert.equal(isInjectableUrl('edge://settings'), false);
    assert.equal(isInjectableUrl('about:blank'), false);
    assert.equal(isInjectableUrl('javascript:alert(1)'), false);
    assert.equal(isInjectableUrl(''), false);
    assert.equal(isInjectableUrl(undefined), false);
  });
});

describe('context menu click and keyboard shortcut handlers', () => {
  it('dispatches valid context-menu clicks and skips unrelated or restricted invocations', async () => {
    const calls = [];
    const handler = createContextMenuClickHandler({
      onTrigger: async (req) => {
        calls.push(req);
        return { ok: true };
      },
    });

    const unknown = await handler({ menuItemId: 'unrelated' }, { id: 1, url: 'https://example.com' });
    assert.deepEqual(unknown, { ok: false, ignored: true });

    const restricted = await handler(
      { menuItemId: CONTEXT_MENU_IDS.GRAMMAR },
      { id: 1, url: 'chrome://settings' }
    );
    assert.equal(restricted.ok, false);
    assert.equal(restricted.code, ERROR_CODES.INVALID_MESSAGE);

    const missingTab = await handler({ menuItemId: CONTEXT_MENU_IDS.GRAMMAR }, undefined);
    assert.equal(missingTab.ok, false);
    assert.equal(missingTab.code, ERROR_CODES.INVALID_MESSAGE);

    await handler(
      { menuItemId: `${CONTEXT_MENU_IDS.TONE_PREFIX}formal`, selectionText: 'Sensitive draft' },
      { id: 42, url: 'https://example.com/editor' }
    );
    assert.deepEqual(calls, [
      {
        source: TRIGGER_SOURCES.CONTEXT_MENU,
        tabId: 42,
        action: WRITING_ACTIONS.TONE,
        tone: 'formal',
      },
    ]);
  });

  it('handles Ctrl+Shift+Y shortcut using saved default tone and ignores unknown commands', async () => {
    const calls = [];
    const handler = createCommandHandler({
      getSettingsImpl: async () => ({
        apiKey: 'not-passed-through',
        modelId: 'vendor/model',
        defaultTone: 'concise',
      }),
      onTrigger: async (req) => {
        calls.push(req);
        return { ok: true };
      },
    });

    const ignored = await handler('some-other-command', { id: 5, url: 'https://example.com' });
    assert.deepEqual(ignored, { ok: false, ignored: true });

    const restricted = await handler(COMMAND_NAMES.OPEN_INLINE, {
      id: 5,
      url: 'chrome://extensions',
    });
    assert.equal(restricted.ok, false);
    assert.equal(restricted.code, ERROR_CODES.INVALID_MESSAGE);

    await handler(COMMAND_NAMES.OPEN_INLINE, { id: 9, url: 'https://example.com/doc' });
    assert.deepEqual(calls, [
      {
        source: TRIGGER_SOURCES.COMMAND,
        tabId: 9,
        action: WRITING_ACTIONS.GRAMMAR,
        tone: 'concise',
      },
    ]);
    assert.equal(JSON.stringify(calls).includes('not-passed-through'), false);
  });

  it('returns NOT_IMPLEMENTED safely when no Stage 2–4 trigger handler is wired yet', async () => {
    const handler = createContextMenuClickHandler();
    const res = await handler(
      { menuItemId: CONTEXT_MENU_IDS.REWRITE },
      { id: 3, url: 'https://example.com' }
    );
    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.NOT_IMPLEMENTED);
  });
});
