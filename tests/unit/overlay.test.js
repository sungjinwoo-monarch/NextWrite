import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const OVERLAY_PATH = resolve(import.meta.dirname, '../../extension/content/overlay.js');
const OVERLAY_SOURCE = readFileSync(OVERLAY_PATH, 'utf8');

function createFakeDom({ innerWidth = 1280, innerHeight = 800 } = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  const shadowRoots = [];
  const hostsById = new Map();

  function addTrackedListener(map, type, fn) {
    if (!map.has(type)) {
      map.set(type, new Set());
    }
    map.get(type).add(fn);
  }

  function removeTrackedListener(map, type, fn) {
    if (map.has(type)) {
      map.get(type).delete(fn);
    }
  }

  function createFakeNode(tagName) {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    let textContentValue = '';
    let idValue = '';

    const node = {
      tagName: tagName.toUpperCase(),
      className: '',
      type: '',
      hidden: false,
      disabled: false,
      style: {},
      children,
      parentNode: null,
      get id() {
        return idValue;
      },
      set id(val) {
        if (idValue) {
          hostsById.delete(idValue);
        }
        idValue = String(val);
      },
      get textContent() {
        return textContentValue;
      },
      set textContent(val) {
        textContentValue = String(val);
      },
      set innerHTML(_val) {
        throw new Error('innerHTML must never be used in overlay.js');
      },
      setAttribute(name, value) {
        attrs.set(name, String(value));
      },
      getAttribute(name) {
        return attrs.has(name) ? attrs.get(name) : null;
      },
      appendChild(child) {
        child.parentNode = node;
        children.push(child);
        if (node === body && child.id) {
          hostsById.set(child.id, child);
        }
        return child;
      },
      remove() {
        if (node.parentNode) {
          const idx = node.parentNode.children.indexOf(node);
          if (idx >= 0) {
            node.parentNode.children.splice(idx, 1);
          }
          node.parentNode = null;
        }
        if (idValue) {
          hostsById.delete(idValue);
        }
      },
      attachShadow(init) {
        const shadow = {
          mode: init.mode,
          children: [],
          appendChild(child) {
            child.parentNode = shadow;
            shadow.children.push(child);
            return child;
          },
        };
        shadowRoots.push({ host: node, mode: init.mode, root: shadow });
        return shadow;
      },
      addEventListener(type, fn) {
        addTrackedListener(listeners, type, fn);
      },
      removeEventListener(type, fn) {
        removeTrackedListener(listeners, type, fn);
      },
      click() {
        const set = listeners.get('click');
        if (set) {
          for (const fn of Array.from(set)) {
            fn({ type: 'click' });
          }
        }
      },
      listenerCount(type) {
        return listeners.has(type) ? listeners.get(type).size : 0;
      },
      getBoundingClientRect() {
        return { width: 380, height: 260 };
      },
    };

    return node;
  }

  function findBy(root, predicate) {
    for (const child of root.children || []) {
      if (predicate(child)) {
        return child;
      }
      const found = findBy(child, predicate);
      if (found) {
        return found;
      }
    }
    return null;
  }

  const body = createFakeNode('body');
  const document = {
    body,
    createElement: (tag) => createFakeNode(tag),
    getElementById: (id) => hostsById.get(id) || null,
    addEventListener: (type, fn) => addTrackedListener(docListeners, type, fn),
    removeEventListener: (type, fn) => removeTrackedListener(docListeners, type, fn),
    dispatchKeyDown(key) {
      const set = docListeners.get('keydown');
      if (set) {
        for (const fn of Array.from(set)) {
          fn({ key });
        }
      }
    },
    listenerCount: (type) => (docListeners.has(type) ? docListeners.get(type).size : 0),
  };

  const window = {
    document,
    innerWidth,
    innerHeight,
    addEventListener: (type, fn) => addTrackedListener(winListeners, type, fn),
    removeEventListener: (type, fn) => removeTrackedListener(winListeners, type, fn),
    listenerCount: (type) => (winListeners.has(type) ? winListeners.get(type).size : 0),
  };

  return {
    document,
    window,
    body,
    shadowRoots,
    findInShadow(shadow, predicate) {
      return findBy(shadow, predicate);
    },
    findButton(shadow, actionName) {
      return findBy(shadow, (node) => node.getAttribute('data-nw-action') === actionName);
    },
  };
}

function loadOverlay() {
  const sandbox = { globalThis: null };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(OVERLAY_SOURCE, sandbox, { filename: 'overlay.js' });
  return sandbox.NextWrite.overlay;
}

describe('overlay positioning', () => {
  const overlayApi = loadOverlay();

  it('positions below anchor when space permits and flips above near bottom of viewport', () => {
    const below = overlayApi.computePosition(
      { top: 100, left: 120, bottom: 124, height: 24 },
      { width: 1280, height: 800 },
      { width: 380, height: 260 }
    );
    assert.equal(below.left, 120);
    assert.equal(below.top, 132);

    const above = overlayApi.computePosition(
      { top: 700, left: 120, bottom: 724, height: 24 },
      { width: 1280, height: 800 },
      { width: 380, height: 260 }
    );
    assert.equal(above.top, 432);
  });

  it('clamps to narrow viewports and handles missing anchor rect', () => {
    const clamped = overlayApi.computePosition(
      { top: 50, left: 900, bottom: 80 },
      { width: 360, height: 640 },
      { width: 380, height: 260 }
    );
    assert.ok(clamped.left >= 12);
    assert.ok(clamped.top >= 12);

    const fallback = overlayApi.computePosition(null, { width: 1024, height: 768 }, { width: 380, height: 260 });
    assert.equal(fallback.left, 1024 - 380 - 12);
    assert.equal(fallback.top, 12);
  });
});

describe('overlay rendering, Shadow DOM, and actions', () => {
  it('mounts inside a closed Shadow DOM with data-nextwrite-ignore and never uses innerHTML', () => {
    const dom = createFakeDom();
    const overlayApi = loadOverlay();

    const instance = overlayApi.createOverlay({
      document: dom.document,
      window: dom.window,
      originalText: '<b>Original</b> text',
      improvedText: '',
      actionLabel: 'Fix Grammar',
      canReplace: true,
    });

    assert.equal(overlayApi.hasActiveOverlay(), true);
    assert.equal(dom.body.children.length, 1);
    assert.equal(dom.shadowRoots.length, 1);
    assert.equal(dom.shadowRoots[0].mode, 'closed');

    const host = dom.shadowRoots[0].host;
    assert.equal(host.id, overlayApi.HOST_ID);
    assert.equal(host.getAttribute('data-nextwrite-ignore'), 'true');

    const shadow = dom.shadowRoots[0].root;
    const xssText = '<img src=x onerror=alert(1)> Polished.';
    instance.setResult(xssText);

    const improvedBox = dom.findInShadow(shadow, (n) => n.className.includes('text-box-improved'));
    assert.equal(improvedBox.textContent, xssText);

    instance.destroy();
  });

  it('transitions cleanly across loading, ready, error, and readonly states', () => {
    const dom = createFakeDom();
    const overlayApi = loadOverlay();

    const instance = overlayApi.createOverlay({
      document: dom.document,
      window: dom.window,
      originalText: 'Draft text.',
      canReplace: true,
    });
    const shadow = dom.shadowRoots[0].root;
    const acceptBtn = dom.findButton(shadow, 'accept');
    const copyBtn = dom.findButton(shadow, 'copy');
    const retryBtn = dom.findButton(shadow, 'retry');
    const discardBtn = dom.findButton(shadow, 'discard');

    // Initial idle state without result
    assert.equal(acceptBtn.disabled, true);
    assert.equal(copyBtn.disabled, true);
    assert.equal(retryBtn.disabled, false);
    assert.equal(discardBtn.disabled, false);

    // Loading state
    instance.setLoading('Checking grammar...');
    assert.equal(instance.getState().status, 'loading');
    assert.equal(acceptBtn.disabled, true);
    assert.equal(copyBtn.disabled, true);
    assert.equal(retryBtn.disabled, true);
    assert.equal(discardBtn.disabled, false);

    // Ready state
    instance.setResult('Polished text.');
    assert.equal(instance.getState().status, 'ready');
    assert.equal(acceptBtn.disabled, false);
    assert.equal(copyBtn.disabled, false);
    assert.equal(retryBtn.disabled, false);

    // Readonly selection disables Accept only
    instance.setCanReplace(false);
    assert.equal(acceptBtn.disabled, true);
    assert.equal(copyBtn.disabled, false);

    // Error state clears improved text and disables Accept/Copy
    instance.setError('Rate limit reached.');
    assert.equal(instance.getState().status, 'error');
    assert.equal(instance.getState().improvedText, '');
    assert.equal(instance.getState().errorMessage, 'Rate limit reached.');
    assert.equal(acceptBtn.disabled, true);
    assert.equal(copyBtn.disabled, true);
    assert.equal(retryBtn.disabled, false);

    instance.destroy();
  });

  it('invokes Accept, Copy, Retry, and Discard callbacks only on explicit user action', () => {
    const dom = createFakeDom();
    const overlayApi = loadOverlay();
    const events = [];

    const instance = overlayApi.createOverlay({
      document: dom.document,
      window: dom.window,
      originalText: 'Original.',
      canReplace: true,
      onAccept: (text) => events.push(['accept', text]),
      onCopy: (text) => events.push(['copy', text]),
      onRetry: () => events.push(['retry']),
      onDiscard: () => events.push(['discard']),
      onDestroy: () => events.push(['destroy']),
    });
    const shadow = dom.shadowRoots[0].root;
    const acceptBtn = dom.findButton(shadow, 'accept');
    const copyBtn = dom.findButton(shadow, 'copy');
    const retryBtn = dom.findButton(shadow, 'retry');
    const discardBtn = dom.findButton(shadow, 'discard');

    // No automatic callbacks or replacement before user clicks
    instance.setResult('Improved.');
    assert.deepEqual(events, []);

    acceptBtn.click();
    copyBtn.click();
    retryBtn.click();
    discardBtn.click();

    assert.deepEqual(events, [
      ['accept', 'Improved.'],
      ['copy', 'Improved.'],
      ['retry'],
      ['discard'],
      ['destroy'],
    ]);
    assert.equal(instance.getState().destroyed, true);
    assert.equal(overlayApi.hasActiveOverlay(), false);
  });

  it('destroys on Escape key, removes all event listeners, and avoids duplicate instances', () => {
    const dom = createFakeDom();
    const overlayApi = loadOverlay();
    let firstDestroyCount = 0;

    const first = overlayApi.createOverlay({
      document: dom.document,
      window: dom.window,
      originalText: 'First.',
      onDestroy: () => {
        firstDestroyCount += 1;
      },
    });
    assert.equal(dom.body.children.length, 1);
    assert.equal(dom.document.listenerCount('keydown'), 1);
    assert.equal(dom.window.listenerCount('resize'), 1);
    assert.equal(dom.window.listenerCount('scroll'), 1);

    // Creating a second instance must replace the first
    const second = overlayApi.createOverlay({
      document: dom.document,
      window: dom.window,
      originalText: 'Second.',
    });
    assert.equal(firstDestroyCount, 1);
    assert.equal(first.getState().destroyed, true);
    assert.equal(dom.body.children.length, 1);
    assert.equal(dom.document.listenerCount('keydown'), 1);
    assert.equal(dom.window.listenerCount('resize'), 1);
    assert.equal(dom.window.listenerCount('scroll'), 1);

    // Escape closes and cleans up all listeners
    dom.document.dispatchKeyDown('Escape');
    assert.equal(second.getState().destroyed, true);
    assert.equal(dom.body.children.length, 0);
    assert.equal(dom.document.listenerCount('keydown'), 0);
    assert.equal(dom.window.listenerCount('resize'), 0);
    assert.equal(dom.window.listenerCount('scroll'), 0);

    // Calling destroy again is safe and idempotent
    second.destroy();
    first.destroy();
    assert.equal(firstDestroyCount, 1);
  });
});
