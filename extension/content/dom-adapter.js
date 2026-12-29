/**
 * NextWrite DOM adapter (Milestone 5, Stage 2).
 *
 * Classic IIFE script (no ES module imports) so Chrome requires zero
 * web_accessible_resources when injecting on demand in Stage 4.
 *
 * Responsibilities:
 * - Detect and validate supported editable elements (<textarea>, text <input>,
 *   contenteditable).
 * - Strictly exclude sensitive fields (password, payment/credit-card, OTP/auth,
 *   and elements or ancestors marked with data-nextwrite-ignore).
 * - Capture selected text and original selection range without altering content.
 * - Replace text safely only when explicitly requested, verifying the selection
 *   is still intact (lost/stale detection) and dispatching framework-compatible
 *   input/change events (React/Vue native value setter + InputEvent fallback).
 * - Never uses innerHTML, never logs user text, and never touches API keys.
 */
(function initNextWriteDomAdapter(globalObj) {
  'use strict';

  var ERROR_CODES = Object.freeze({
    NO_SELECTION: 'NO_SELECTION',
    SENSITIVE_FIELD: 'SENSITIVE_FIELD',
    UNSUPPORTED_FIELD: 'UNSUPPORTED_FIELD',
    SELECTION_LOST: 'SELECTION_LOST',
    INVALID_REPLACEMENT: 'INVALID_REPLACEMENT',
  });

  var ALLOWED_INPUT_TYPES = new Set(['', 'text', 'search', 'url']);

  var SENSITIVE_AUTOCOMPLETE_TOKENS = new Set([
    'current-password',
    'new-password',
    'one-time-code',
    'webauthn',
  ]);

  var SENSITIVE_NAME_ID_PATTERN =
    /(?:^|[-_\s])(password|passwd|pwd|cvv|cvc|csc|ccnum|ccnumber|cardnumber|card-number|card_number|creditcard|credit-card|credit_card|iban|routing|ssn|otp|pin)(?:$|[-_\s])|cardNumber|creditCard|routingNumber|ccNumber/i;

  function getAttribute(el, name) {
    if (!el || typeof el.getAttribute !== 'function') {
      return null;
    }
    return el.getAttribute(name);
  }

  function hasAttribute(el, name) {
    if (!el) {
      return false;
    }
    if (typeof el.hasAttribute === 'function') {
      return el.hasAttribute(name);
    }
    return getAttribute(el, name) !== null;
  }

  function getTagName(el) {
    if (!el || typeof el.tagName !== 'string') {
      return '';
    }
    return el.tagName.toUpperCase();
  }

  function isElementNode(node) {
    return Boolean(node && node.nodeType === 1);
  }

  function asElement(node) {
    if (!node) {
      return null;
    }
    if (isElementNode(node)) {
      return node;
    }
    return node.parentElement || (isElementNode(node.parentNode) ? node.parentNode : null);
  }

  function hasIgnoreMarker(el) {
    var current = asElement(el);
    while (current) {
      if (hasAttribute(current, 'data-nextwrite-ignore')) {
        var value = getAttribute(current, 'data-nextwrite-ignore');
        if (typeof value !== 'string' || value.trim().toLowerCase() !== 'false') {
          return true;
        }
      }
      current = current.parentElement || (isElementNode(current.parentNode) ? current.parentNode : null);
    }
    return false;
  }

  function hasSensitiveAutocomplete(el) {
    var raw = getAttribute(el, 'autocomplete');
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return false;
    }
    var tokens = raw.toLowerCase().split(/\s+/);
    for (var i = 0; i < tokens.length; i += 1) {
      var token = tokens[i];
      if (token.indexOf('cc-') === 0 || SENSITIVE_AUTOCOMPLETE_TOKENS.has(token)) {
        return true;
      }
    }
    return false;
  }

  function hasSensitiveIdentity(el) {
    var nameAttr = getAttribute(el, 'name') || '';
    var idAttr = getAttribute(el, 'id') || el.id || '';
    return SENSITIVE_NAME_ID_PATTERN.test(nameAttr) || SENSITIVE_NAME_ID_PATTERN.test(idAttr);
  }

  /**
   * Determine whether an element (or its ancestor opt-out) is sensitive and must
   * never be read or edited by NextWrite.
   * @param {Element | Node | null | undefined} node
   * @returns {boolean}
   */
  function isSensitiveElement(node) {
    var el = asElement(node);
    if (!el) {
      return false;
    }

    if (hasIgnoreMarker(el)) {
      return true;
    }

    var tag = getTagName(el);
    if (tag === 'INPUT') {
      var type = (getAttribute(el, 'type') || el.type || 'text').toLowerCase();
      if (type === 'password') {
        return true;
      }
    }

    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (hasSensitiveAutocomplete(el) || hasSensitiveIdentity(el)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Determine whether an element is a supported <textarea> or text <input>.
   * @param {Element | null | undefined} el
   * @returns {boolean}
   */
  function isSupportedTextControl(el) {
    if (!el || !isElementNode(el)) {
      return false;
    }
    if (el.disabled || el.readOnly) {
      return false;
    }
    var tag = getTagName(el);
    if (tag === 'TEXTAREA') {
      return true;
    }
    if (tag === 'INPUT') {
      var type = (getAttribute(el, 'type') || el.type || 'text').trim().toLowerCase();
      return ALLOWED_INPUT_TYPES.has(type);
    }
    return false;
  }

  function isContentEditableElement(el) {
    if (!el || !isElementNode(el)) {
      return false;
    }
    if (el.isContentEditable === true) {
      return true;
    }
    var attr = getAttribute(el, 'contenteditable');
    if (typeof attr === 'string') {
      var normalized = attr.trim().toLowerCase();
      return normalized === '' || normalized === 'true' || normalized === 'plaintext-only';
    }
    return false;
  }

  function findContentEditableRoot(node) {
    var current = asElement(node);
    var root = null;
    while (current) {
      if (isContentEditableElement(current)) {
        root = current;
      } else if (root) {
        break;
      }
      current = current.parentElement || (isElementNode(current.parentNode) ? current.parentNode : null);
    }
    return root;
  }

  function isNodeInside(root, node) {
    if (!root || !node) {
      return false;
    }
    if (typeof root.contains === 'function') {
      return root.contains(node);
    }
    var current = node;
    while (current) {
      if (current === root) {
        return true;
      }
      current = current.parentNode;
    }
    return false;
  }

  function setNativeControlValue(win, el, nextValue) {
    var tag = getTagName(el);
    var proto = null;
    if (tag === 'TEXTAREA' && win && win.HTMLTextAreaElement) {
      proto = win.HTMLTextAreaElement.prototype;
    } else if (tag === 'INPUT' && win && win.HTMLInputElement) {
      proto = win.HTMLInputElement.prototype;
    }

    var descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(el, nextValue);
    } else {
      el.value = nextValue;
    }
  }

  function dispatchInputEvents(win, el, insertedText, includeChange) {
    if (!el || typeof el.dispatchEvent !== 'function') {
      return;
    }

    var InputEventCtor = win && typeof win.InputEvent === 'function' ? win.InputEvent : null;
    var EventCtor = win && typeof win.Event === 'function' ? win.Event : null;

    var inputEvent = null;
    if (InputEventCtor) {
      try {
        inputEvent = new InputEventCtor('input', {
          bubbles: true,
          cancelable: false,
          inputType: 'insertReplacementText',
          data: insertedText,
        });
      } catch {
        inputEvent = null;
      }
    }

    if (!inputEvent && EventCtor) {
      inputEvent = new EventCtor('input', { bubbles: true, cancelable: false });
    }

    if (inputEvent) {
      el.dispatchEvent(inputEvent);
    }

    if (includeChange && EventCtor) {
      el.dispatchEvent(new EventCtor('change', { bubbles: true, cancelable: false }));
    }
  }

  function captureFromTextControl(el) {
    if (isSensitiveElement(el)) {
      return {
        ok: false,
        code: ERROR_CODES.SENSITIVE_FIELD,
        error: 'NextWrite does not interact with sensitive or ignored fields.',
      };
    }

    if (!isSupportedTextControl(el)) {
      return {
        ok: false,
        code: ERROR_CODES.UNSUPPORTED_FIELD,
        error: 'This field type cannot be edited inline by NextWrite.',
      };
    }

    var start = el.selectionStart;
    var end = el.selectionEnd;
    if (typeof start !== 'number' || typeof end !== 'number' || start === end) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select text before invoking NextWrite.',
      };
    }

    var value = typeof el.value === 'string' ? el.value : '';
    var selectedText = value.slice(start, end);
    if (selectedText.trim().length === 0) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select non-empty text before invoking NextWrite.',
      };
    }

    return {
      ok: true,
      kind: 'text_control',
      canReplace: true,
      element: el,
      originalText: selectedText,
      fullValueSnapshot: value,
      start: start,
      end: end,
      selectionDirection: el.selectionDirection || 'none',
    };
  }

  function captureFromContentEditable(selection, editableRoot) {
    if (isSensitiveElement(editableRoot)) {
      return {
        ok: false,
        code: ERROR_CODES.SENSITIVE_FIELD,
        error: 'NextWrite does not interact with sensitive or ignored fields.',
      };
    }

    if (!selection || selection.rangeCount < 1) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select text before invoking NextWrite.',
      };
    }

    var range = selection.getRangeAt(0);
    if (!range || range.collapsed) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select text before invoking NextWrite.',
      };
    }

    var selectedText = range.toString();
    if (selectedText.trim().length === 0) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select non-empty text before invoking NextWrite.',
      };
    }

    var clonedRange = typeof range.cloneRange === 'function' ? range.cloneRange() : range;

    return {
      ok: true,
      kind: 'contenteditable',
      canReplace: true,
      element: editableRoot,
      originalText: selectedText,
      rootTextSnapshot: typeof editableRoot.textContent === 'string' ? editableRoot.textContent : '',
      range: clonedRange,
    };
  }

  function findTextControlFromRange(range, selectedText) {
    if (!range) {
      return null;
    }

    var common = range.commonAncestorContainer;
    var commonTag = getTagName(common);
    if (commonTag === 'INPUT' || commonTag === 'TEXTAREA') {
      return common;
    }

    var startContainer = range.startContainer;
    var startIsElement = isElementNode(startContainer);

    // Chromium can expose a <textarea>/<input> selection through window.getSelection()
    // with startContainer pointing to the control's parent element rather than the
    // control itself when focus moved off the field (e.g. during context-menu invocation).
    if (startIsElement && startContainer.childNodes && typeof range.startOffset === 'number') {
      var endOffset =
        range.endContainer === startContainer && typeof range.endOffset === 'number'
          ? Math.max(range.endOffset, range.startOffset + 1)
          : range.startOffset + 1;

      var directMatches = [];
      for (var i = range.startOffset; i < endOffset && i < startContainer.childNodes.length; i += 1) {
        var child = startContainer.childNodes[i];
        var childTag = getTagName(child);
        if (childTag === 'INPUT' || childTag === 'TEXTAREA') {
          directMatches.push(child);
        }
      }
      if (directMatches.length === 1) {
        return directMatches[0];
      }
    }

    // Fallback: when the range is anchored on an element container (never a plain
    // prose text node), look for a single control whose own selection matches verbatim.
    if (
      startIsElement &&
      common &&
      typeof common.querySelectorAll === 'function' &&
      typeof selectedText === 'string' &&
      selectedText.length > 0
    ) {
      var candidates = common.querySelectorAll('textarea, input');
      var matchingControls = [];
      for (var j = 0; j < candidates.length; j += 1) {
        var candidate = candidates[j];
        var cStart = candidate.selectionStart;
        var cEnd = candidate.selectionEnd;
        if (
          typeof cStart === 'number' &&
          typeof cEnd === 'number' &&
          cStart !== cEnd &&
          typeof candidate.value === 'string' &&
          candidate.value.slice(cStart, cEnd) === selectedText
        ) {
          matchingControls.push(candidate);
        }
      }
      if (matchingControls.length === 1) {
        return matchingControls[0];
      }
    }

    return null;
  }

  /**
   * Capture the active text selection without mutating the page.
   * Falls back to kind: 'readonly' (canReplace: false) for non-editable text so
   * Stage 3 can still display a preview with Copy fallback.
   *
   * @param {Document} [docOverride]
   * @param {Window} [winOverride]
   */
  function captureSelection(docOverride, winOverride) {
    var win = winOverride || globalObj;
    var doc = docOverride || (win && win.document);
    if (!doc) {
      return {
        ok: false,
        code: ERROR_CODES.UNSUPPORTED_FIELD,
        error: 'Document is unavailable.',
      };
    }

    var activeEl = doc.activeElement;
    var activeTag = getTagName(activeEl);

    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      return captureFromTextControl(activeEl);
    }

    var selection = win && typeof win.getSelection === 'function' ? win.getSelection() : null;
    if (!selection || selection.rangeCount < 1) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select text before invoking NextWrite.',
      };
    }

    var range = selection.getRangeAt(0);
    if (!range || range.collapsed) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select text before invoking NextWrite.',
      };
    }

    var textControl = findTextControlFromRange(range, range.toString());
    if (textControl) {
      return captureFromTextControl(textControl);
    }

    var editableRoot = findContentEditableRoot(range.commonAncestorContainer || selection.anchorNode);
    if (editableRoot) {
      return captureFromContentEditable(selection, editableRoot);
    }

    var startEl = asElement(range.startContainer);
    var endEl = asElement(range.endContainer);
    if (isSensitiveElement(startEl) || isSensitiveElement(endEl) || isSensitiveElement(activeEl)) {
      return {
        ok: false,
        code: ERROR_CODES.SENSITIVE_FIELD,
        error: 'NextWrite does not interact with sensitive or ignored fields.',
      };
    }

    var text = range.toString();
    if (text.trim().length === 0) {
      return {
        ok: false,
        code: ERROR_CODES.NO_SELECTION,
        error: 'Select non-empty text before invoking NextWrite.',
      };
    }

    return {
      ok: true,
      kind: 'readonly',
      canReplace: false,
      element: null,
      originalText: text,
    };
  }

  /**
   * Replace the previously captured selection if and only if the target field
   * is still valid, non-sensitive, connected, and unchanged since capture.
   *
   * @param {object} capture
   * @param {string} newText
   * @param {Document} [docOverride]
   * @param {Window} [winOverride]
   */
  function replaceSelection(capture, newText, docOverride, winOverride) {
    if (typeof newText !== 'string' || newText.length === 0) {
      return {
        ok: false,
        code: ERROR_CODES.INVALID_REPLACEMENT,
        error: 'Replacement text must be a non-empty string.',
      };
    }

    if (!capture || capture.ok !== true || !capture.canReplace || !capture.element) {
      return {
        ok: false,
        code: ERROR_CODES.UNSUPPORTED_FIELD,
        error: 'Selected text cannot be replaced inline. Copy the result instead.',
      };
    }

    var win = winOverride || globalObj;
    var doc = docOverride || (win && win.document);
    var el = capture.element;

    if (el.isConnected === false) {
      return {
        ok: false,
        code: ERROR_CODES.SELECTION_LOST,
        error: 'The original field is no longer on the page. Copy the result instead.',
      };
    }

    if (isSensitiveElement(el)) {
      return {
        ok: false,
        code: ERROR_CODES.SENSITIVE_FIELD,
        error: 'NextWrite does not interact with sensitive or ignored fields.',
      };
    }

    if (capture.kind === 'text_control') {
      if (!isSupportedTextControl(el)) {
        return {
          ok: false,
          code: ERROR_CODES.UNSUPPORTED_FIELD,
          error: 'The field is no longer editable. Copy the result instead.',
        };
      }

      var currentValue = typeof el.value === 'string' ? el.value : '';
      if (
        currentValue !== capture.fullValueSnapshot ||
        currentValue.slice(capture.start, capture.end) !== capture.originalText
      ) {
        return {
          ok: false,
          code: ERROR_CODES.SELECTION_LOST,
          error: 'The original text changed. Copy the result and paste it manually.',
        };
      }

      var nextValue = currentValue.slice(0, capture.start) + newText + currentValue.slice(capture.end);
      setNativeControlValue(win, el, nextValue);

      if (typeof el.focus === 'function') {
        el.focus();
      }
      if (typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(
          capture.start,
          capture.start + newText.length,
          capture.selectionDirection || 'none'
        );
      }

      dispatchInputEvents(win, el, newText, true);

      return {
        ok: true,
        kind: 'text_control',
        replaced: true,
        text: newText,
      };
    }

    if (capture.kind === 'contenteditable') {
      if (!isContentEditableElement(el)) {
        return {
          ok: false,
          code: ERROR_CODES.UNSUPPORTED_FIELD,
          error: 'The field is no longer editable. Copy the result instead.',
        };
      }

      var currentText = typeof el.textContent === 'string' ? el.textContent : '';
      var range = capture.range;
      if (
        currentText !== capture.rootTextSnapshot ||
        !range ||
        !isNodeInside(el, range.startContainer) ||
        !isNodeInside(el, range.endContainer) ||
        range.toString() !== capture.originalText
      ) {
        return {
          ok: false,
          code: ERROR_CODES.SELECTION_LOST,
          error: 'The original text changed. Copy the result and paste it manually.',
        };
      }

      if (typeof el.focus === 'function') {
        el.focus();
      }

      var selection = win && typeof win.getSelection === 'function' ? win.getSelection() : null;
      if (selection && typeof selection.removeAllRanges === 'function' && typeof selection.addRange === 'function') {
        selection.removeAllRanges();
        selection.addRange(range);
      }

      var insertedViaCommand = false;
      if (doc && typeof doc.execCommand === 'function') {
        try {
          insertedViaCommand = Boolean(doc.execCommand('insertText', false, newText));
        } catch {
          insertedViaCommand = false;
        }
      }

      if (!insertedViaCommand) {
        if (!doc || typeof doc.createTextNode !== 'function') {
          return {
            ok: false,
            code: ERROR_CODES.SELECTION_LOST,
            error: 'Could not replace content in this editor. Copy the result instead.',
          };
        }
        range.deleteContents();
        var textNode = doc.createTextNode(newText);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        if (selection && typeof selection.removeAllRanges === 'function' && typeof selection.addRange === 'function') {
          selection.removeAllRanges();
          selection.addRange(range);
        }
        dispatchInputEvents(win, el, newText, false);
      }

      return {
        ok: true,
        kind: 'contenteditable',
        replaced: true,
        text: newText,
      };
    }

    return {
      ok: false,
      code: ERROR_CODES.UNSUPPORTED_FIELD,
      error: 'Selected text cannot be replaced inline. Copy the result instead.',
    };
  }

  var api = Object.freeze({
    ERROR_CODES: ERROR_CODES,
    isSensitiveElement: isSensitiveElement,
    isSupportedTextControl: isSupportedTextControl,
    captureSelection: captureSelection,
    replaceSelection: replaceSelection,
  });

  if (globalObj) {
    globalObj.NextWrite = globalObj.NextWrite || {};
    globalObj.NextWrite.domAdapter = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
