import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const ADAPTER_PATH = resolve(import.meta.dirname, '../../extension/content/dom-adapter.js');
const ADAPTER_SOURCE = readFileSync(ADAPTER_PATH, 'utf8');

function loadDomAdapter() {
  const sandbox = { globalThis: null };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(ADAPTER_SOURCE, sandbox, { filename: 'dom-adapter.js' });
  return sandbox.NextWrite.domAdapter;
}

class FakeEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles);
    this.cancelable = Boolean(init.cancelable);
  }
}

class FakeInputEvent extends FakeEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.inputType = init.inputType;
    this.data = init.data;
  }
}

function makeElement({
  tagName = 'DIV',
  attrs = {},
  props = {},
  parentElement = null,
  textContent = '',
} = {}) {
  const attrMap = new Map(
    Object.entries(attrs).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  const events = [];

  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    parentElement,
    parentNode: parentElement,
    isConnected: true,
    disabled: false,
    readOnly: false,
    isContentEditable: false,
    textContent,
    id: attrs.id || '',
    type: attrs.type || '',
    focusCount: 0,
    events,
    getAttribute(name) {
      const key = name.toLowerCase();
      return attrMap.has(key) ? attrMap.get(key) : null;
    },
    hasAttribute(name) {
      return attrMap.has(name.toLowerCase());
    },
    setAttribute(name, value) {
      attrMap.set(name.toLowerCase(), String(value));
    },
    dispatchEvent(event) {
      events.push(event);
      return true;
    },
    focus() {
      this.focusCount += 1;
    },
    contains(target) {
      let current = target;
      while (current) {
        if (current === el) {
          return true;
        }
        current = current.parentNode;
      }
      return false;
    },
    ...props,
  };

  return el;
}

function makeTextControl({ tagName = 'TEXTAREA', value = '', start = 0, end = 0, attrs = {}, props = {} }) {
  let internalValue = value;
  const control = makeElement({
    tagName,
    attrs,
    props: {
      selectionStart: start,
      selectionEnd: end,
      selectionDirection: 'forward',
      setSelectionRange(s, e, dir = 'none') {
        this.selectionStart = s;
        this.selectionEnd = e;
        this.selectionDirection = dir;
      },
      ...props,
    },
  });

  Object.defineProperty(control, 'value', {
    configurable: true,
    get() {
      return internalValue;
    },
    set(v) {
      internalValue = String(v);
    },
  });

  return control;
}

function makeFakeRange({ container, text, collapsed = false }) {
  let content = text;
  const insertedNodes = [];
  const range = {
    collapsed,
    startContainer: container,
    endContainer: container,
    commonAncestorContainer: container,
    insertedNodes,
    deleted: false,
    toString() {
      return content;
    },
    cloneRange() {
      return makeFakeRange({ container, text: content, collapsed });
    },
    deleteContents() {
      this.deleted = true;
      content = '';
    },
    insertNode(node) {
      insertedNodes.push(node);
      content = node.nodeValue || '';
    },
    setStartAfter() {},
    collapse(state) {
      this.collapsed = Boolean(state);
    },
  };
  return range;
}

describe('dom-adapter field classification and sensitivity checks', () => {
  const adapter = loadDomAdapter();

  it('supports textarea and plain text/search/url inputs, excluding others and disabled/readonly', () => {
    assert.equal(adapter.isSupportedTextControl(makeElement({ tagName: 'TEXTAREA' })), true);
    assert.equal(adapter.isSupportedTextControl(makeElement({ tagName: 'INPUT' })), true);
    assert.equal(
      adapter.isSupportedTextControl(makeElement({ tagName: 'INPUT', attrs: { type: 'text' } })),
      true
    );
    assert.equal(
      adapter.isSupportedTextControl(makeElement({ tagName: 'INPUT', attrs: { type: 'search' } })),
      true
    );
    assert.equal(
      adapter.isSupportedTextControl(makeElement({ tagName: 'INPUT', attrs: { type: 'url' } })),
      true
    );

    for (const type of ['password', 'email', 'tel', 'number', 'hidden', 'checkbox', 'file']) {
      assert.equal(
        adapter.isSupportedTextControl(makeElement({ tagName: 'INPUT', attrs: { type } })),
        false,
        `expected input[type=${type}] to be excluded`
      );
    }

    assert.equal(
      adapter.isSupportedTextControl(makeElement({ tagName: 'TEXTAREA', props: { disabled: true } })),
      false
    );
    assert.equal(
      adapter.isSupportedTextControl(makeElement({ tagName: 'TEXTAREA', props: { readOnly: true } })),
      false
    );
    assert.equal(adapter.isSupportedTextControl(makeElement({ tagName: 'DIV' })), false);
  });

  it('excludes password, payment, credit-card, OTP, and data-nextwrite-ignore fields without false positives', () => {
    assert.equal(
      adapter.isSensitiveElement(makeElement({ tagName: 'INPUT', attrs: { type: 'password' } })),
      true
    );

    for (const ac of ['cc-number', 'cc-name', 'cc-exp', 'cc-csc', 'current-password', 'new-password', 'one-time-code']) {
      assert.equal(
        adapter.isSensitiveElement(makeElement({ tagName: 'INPUT', attrs: { autocomplete: ac } })),
        true,
        `expected autocomplete=${ac} to be sensitive`
      );
    }

    for (const id of ['cardNumber', 'credit-card', 'cvv', 'cvc', 'user_password', 'billing-iban', 'ssn']) {
      assert.equal(
        adapter.isSensitiveElement(makeElement({ tagName: 'INPUT', attrs: { id } })),
        true,
        `expected id=${id} to be sensitive`
      );
    }

    const ignoredParent = makeElement({
      tagName: 'FORM',
      attrs: { 'data-nextwrite-ignore': '' },
    });
    const childTextarea = makeElement({ tagName: 'TEXTAREA', parentElement: ignoredParent });
    assert.equal(adapter.isSensitiveElement(childTextarea), true);

    const optInTextarea = makeElement({
      tagName: 'TEXTAREA',
      attrs: { 'data-nextwrite-ignore': 'false' },
    });
    assert.equal(adapter.isSensitiveElement(optInTextarea), false);

    // Ordinary writing fields must not trigger false positives
    for (const name of ['comment', 'opinion', 'blog-body', 'draft', 'message', 'description']) {
      assert.equal(
        adapter.isSensitiveElement(makeElement({ tagName: 'TEXTAREA', attrs: { name, id: name } })),
        false,
        `expected ordinary field ${name} not to be flagged`
      );
    }
  });
});

describe('dom-adapter textarea and input capture/replacement', () => {
  const adapter = loadDomAdapter();

  it('captures selection without modifying textarea and replaces via native setter + input/change events', () => {
    let nativeSetterCalled = false;
    class FakeHTMLTextAreaElement {}
    Object.defineProperty(FakeHTMLTextAreaElement.prototype, 'value', {
      configurable: true,
      set(val) {
        nativeSetterCalled = true;
        this._nativeSet = val;
      },
    });

    const textarea = makeTextControl({
      tagName: 'TEXTAREA',
      value: 'Hello wrld today.',
      start: 6,
      end: 10,
      props: { name: 'draft' },
    });

    // Bridge fake native setter to also update control value
    Object.defineProperty(FakeHTMLTextAreaElement.prototype, 'value', {
      configurable: true,
      set(val) {
        nativeSetterCalled = true;
        Object.getOwnPropertyDescriptor(textarea, 'value').set.call(this, val);
      },
    });

    const doc = { activeElement: textarea };
    const win = {
      document: doc,
      HTMLTextAreaElement: FakeHTMLTextAreaElement,
      InputEvent: FakeInputEvent,
      Event: FakeEvent,
    };

    const capture = adapter.captureSelection(doc, win);
    assert.equal(capture.ok, true);
    assert.equal(capture.kind, 'text_control');
    assert.equal(capture.canReplace, true);
    assert.equal(capture.originalText, 'wrld');
    assert.equal(textarea.value, 'Hello wrld today.');

    const replaced = adapter.replaceSelection(capture, 'world', doc, win);
    assert.equal(replaced.ok, true);
    assert.equal(replaced.replaced, true);
    assert.equal(nativeSetterCalled, true);
    assert.equal(textarea.value, 'Hello world today.');
    assert.equal(textarea.selectionStart, 6);
    assert.equal(textarea.selectionEnd, 11);
    assert.equal(textarea.focusCount, 1);

    assert.equal(textarea.events.length, 2);
    assert.equal(textarea.events[0].type, 'input');
    assert.equal(textarea.events[0].bubbles, true);
    assert.equal(textarea.events[0].inputType, 'insertReplacementText');
    assert.equal(textarea.events[0].data, 'world');
    assert.equal(textarea.events[1].type, 'change');
    assert.equal(textarea.events[1].bubbles, true);
  });

  it('supports text input replacement and blocks sensitive or collapsed controls', () => {
    const input = makeTextControl({
      tagName: 'INPUT',
      value: 'Quick fox',
      start: 0,
      end: 5,
      attrs: { type: 'text' },
    });
    const doc = { activeElement: input };
    const win = { document: doc, InputEvent: FakeInputEvent, Event: FakeEvent };

    const capture = adapter.captureSelection(doc, win);
    assert.equal(capture.ok, true);
    const res = adapter.replaceSelection(capture, 'Fast', doc, win);
    assert.equal(res.ok, true);
    assert.equal(input.value, 'Fast fox');

    const pwd = makeTextControl({
      tagName: 'INPUT',
      value: 'secret123',
      start: 0,
      end: 6,
      attrs: { type: 'password' },
    });
    const pwdCapture = adapter.captureSelection({ activeElement: pwd }, win);
    assert.equal(pwdCapture.ok, false);
    assert.equal(pwdCapture.code, adapter.ERROR_CODES.SENSITIVE_FIELD);

    const collapsed = makeTextControl({
      tagName: 'TEXTAREA',
      value: 'Hello',
      start: 2,
      end: 2,
    });
    const emptyCapture = adapter.captureSelection({ activeElement: collapsed }, win);
    assert.equal(emptyCapture.ok, false);
    assert.equal(emptyCapture.code, adapter.ERROR_CODES.NO_SELECTION);
  });
});

describe('dom-adapter contenteditable, readonly fallback, and lost selections', () => {
  const adapter = loadDomAdapter();

  it('replaces contenteditable text via execCommand when supported', () => {
    const editor = makeElement({
      tagName: 'DIV',
      attrs: { contenteditable: 'true' },
      props: { isContentEditable: true },
      textContent: 'Original draft text.',
    });
    const range = makeFakeRange({ container: editor, text: 'draft' });
    let execArgs = null;
    const selection = {
      rangeCount: 1,
      anchorNode: editor,
      getRangeAt: () => range,
      removeAllRanges() {},
      addRange() {},
    };
    const doc = {
      activeElement: editor,
      execCommand(...args) {
        execArgs = args;
        return true;
      },
    };
    const win = {
      document: doc,
      getSelection: () => selection,
      InputEvent: FakeInputEvent,
      Event: FakeEvent,
    };

    const capture = adapter.captureSelection(doc, win);
    assert.equal(capture.ok, true);
    assert.equal(capture.kind, 'contenteditable');
    assert.equal(capture.originalText, 'draft');

    const res = adapter.replaceSelection(capture, 'polished draft', doc, win);
    assert.equal(res.ok, true);
    assert.deepEqual(execArgs, ['insertText', false, 'polished draft']);
  });

  it('falls back to safe createTextNode replacement and dispatches input event when execCommand fails', () => {
    const editor = makeElement({
      tagName: 'DIV',
      attrs: { contenteditable: 'true' },
      props: { isContentEditable: true },
      textContent: 'Hello world.',
    });
    const range = makeFakeRange({ container: editor, text: 'world' });
    const selection = {
      rangeCount: 1,
      anchorNode: editor,
      getRangeAt: () => range,
      removeAllRanges() {},
      addRange() {},
    };
    const doc = {
      activeElement: editor,
      execCommand: () => false,
      createTextNode: (value) => ({ nodeType: 3, nodeValue: value }),
    };
    const win = {
      document: doc,
      getSelection: () => selection,
      InputEvent: FakeInputEvent,
      Event: FakeEvent,
    };

    const capture = adapter.captureSelection(doc, win);
    const payload = '<img src=x onerror=alert(1)>';
    const res = adapter.replaceSelection(capture, payload, doc, win);

    assert.equal(res.ok, true);
    assert.equal(capture.range.deleted, true);
    assert.equal(capture.range.insertedNodes.length, 1);
    assert.equal(capture.range.insertedNodes[0].nodeType, 3);
    assert.equal(capture.range.insertedNodes[0].nodeValue, payload);
    assert.equal(editor.events.length, 1);
    assert.equal(editor.events[0].type, 'input');
  });

  it('captures readonly webpage selection with canReplace false and refuses inline replacement', () => {
    const paragraph = makeElement({ tagName: 'P', textContent: 'Read only text.' });
    const range = makeFakeRange({ container: paragraph, text: 'Read only' });
    const doc = { activeElement: makeElement({ tagName: 'BODY' }) };
    const win = {
      document: doc,
      getSelection: () => ({ rangeCount: 1, anchorNode: paragraph, getRangeAt: () => range }),
    };

    const capture = adapter.captureSelection(doc, win);
    assert.equal(capture.ok, true);
    assert.equal(capture.kind, 'readonly');
    assert.equal(capture.canReplace, false);
    assert.equal(capture.originalText, 'Read only');

    const replaceRes = adapter.replaceSelection(capture, 'Edited', doc, win);
    assert.equal(replaceRes.ok, false);
    assert.equal(replaceRes.code, adapter.ERROR_CODES.UNSUPPORTED_FIELD);
  });

  it('detects lost/mutated selections, disconnected nodes, and newly sensitive fields', () => {
    const textarea = makeTextControl({
      tagName: 'TEXTAREA',
      value: 'Before change',
      start: 0,
      end: 6,
    });
    const doc = { activeElement: textarea };
    const win = { document: doc, InputEvent: FakeInputEvent, Event: FakeEvent };

    const capture = adapter.captureSelection(doc, win);
    assert.equal(capture.ok, true);

    // Mutate value before replacement
    textarea.value = 'User edited this';
    const stale = adapter.replaceSelection(capture, 'After', doc, win);
    assert.equal(stale.ok, false);
    assert.equal(stale.code, adapter.ERROR_CODES.SELECTION_LOST);

    // Disconnect element
    textarea.value = 'Before change';
    textarea.isConnected = false;
    const detached = adapter.replaceSelection(capture, 'After', doc, win);
    assert.equal(detached.ok, false);
    assert.equal(detached.code, adapter.ERROR_CODES.SELECTION_LOST);

    // Dynamically marked sensitive
    textarea.isConnected = true;
    textarea.setAttribute('data-nextwrite-ignore', 'true');
    const nowSensitive = adapter.replaceSelection(capture, 'After', doc, win);
    assert.equal(nowSensitive.ok, false);
    assert.equal(nowSensitive.code, adapter.ERROR_CODES.SENSITIVE_FIELD);

    // Invalid empty replacement
    const emptyReplacement = adapter.replaceSelection(capture, '', doc, win);
    assert.equal(emptyReplacement.ok, false);
    assert.equal(emptyReplacement.code, adapter.ERROR_CODES.INVALID_REPLACEMENT);
  });

  it('captures and replaces textarea selection even when focus moved off the textarea (Chrome context-menu regression)', () => {
    const initial =
      'This sentence have a few grammar mistake and could reads much more smoothly for professional readers.';
    const textarea = makeTextControl({
      tagName: 'TEXTAREA',
      value: initial,
      start: 0,
      end: initial.length,
      attrs: { id: 'qa-textarea' },
    });

    const section = makeElement({
      tagName: 'SECTION',
      props: {
        childNodes: [textarea],
        querySelectorAll: (selector) => (selector.includes('textarea') ? [textarea] : []),
      },
    });
    textarea.parentElement = section;
    textarea.parentNode = section;

    // Simulate Chromium returning the textarea selection on the parent <section>
    // while document.activeElement shifted to <body> during context-menu invocation.
    const range = {
      collapsed: false,
      startContainer: section,
      endContainer: section,
      commonAncestorContainer: section,
      startOffset: 0,
      endOffset: 1,
      toString: () => initial,
      cloneRange() {
        return this;
      },
    };
    const doc = { activeElement: makeElement({ tagName: 'BODY' }) };
    const win = {
      document: doc,
      getSelection: () => ({ rangeCount: 1, anchorNode: section, getRangeAt: () => range }),
      InputEvent: FakeInputEvent,
      Event: FakeEvent,
    };

    const capture = adapter.captureSelection(doc, win);
    assert.equal(capture.ok, true);
    assert.equal(capture.kind, 'text_control');
    assert.equal(capture.canReplace, true);
    assert.equal(capture.element, textarea);
    assert.equal(capture.originalText, initial);

    const improved =
      'This sentence has a few grammar mistakes and could read much more smoothly for professional readers.';
    const replaced = adapter.replaceSelection(capture, improved, doc, win);
    assert.equal(replaced.ok, true);
    assert.equal(textarea.value, improved);
    assert.equal(textarea.events.some((e) => e.type === 'input' && e.bubbles), true);
    assert.equal(textarea.events.some((e) => e.type === 'change' && e.bubbles), true);

    // Ensure sensitive and readonly controls resolved via range are still blocked
    const pwd = makeTextControl({
      tagName: 'INPUT',
      value: 'secret-value',
      start: 0,
      end: 6,
      attrs: { type: 'password' },
    });
    const pwdParent = makeElement({ tagName: 'DIV', props: { childNodes: [pwd] } });
    const pwdRange = {
      collapsed: false,
      startContainer: pwdParent,
      endContainer: pwdParent,
      commonAncestorContainer: pwdParent,
      startOffset: 0,
      endOffset: 1,
      toString: () => 'secret',
    };
    const pwdWin = {
      document: doc,
      getSelection: () => ({ rangeCount: 1, anchorNode: pwdParent, getRangeAt: () => pwdRange }),
    };
    const pwdCapture = adapter.captureSelection(doc, pwdWin);
    assert.equal(pwdCapture.ok, false);
    assert.equal(pwdCapture.code, adapter.ERROR_CODES.SENSITIVE_FIELD);

    // Real read-only prose selection (Text node startContainer) stays readonly / Copy-only
    const proseTextNode = { nodeType: 3, parentElement: section, parentNode: section };
    const proseRange = {
      collapsed: false,
      startContainer: proseTextNode,
      endContainer: proseTextNode,
      commonAncestorContainer: section,
      startOffset: 0,
      endOffset: 12,
      toString: () => initial,
    };
    const proseWin = {
      document: doc,
      getSelection: () => ({ rangeCount: 1, anchorNode: proseTextNode, getRangeAt: () => proseRange }),
    };
    const proseCapture = adapter.captureSelection(doc, proseWin);
    assert.equal(proseCapture.ok, true);
    assert.equal(proseCapture.kind, 'readonly');
    assert.equal(proseCapture.canReplace, false);
  });
});
