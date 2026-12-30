/**
 * NextWrite inline preview overlay (Milestone 5, Stage 3).
 *
 * Classic IIFE module (no ES module imports, zero web_accessible_resources).
 *
 * Security & architecture notes:
 * - Uses a closed Shadow DOM solely for UI and CSS isolation from the host page,
 *   NOT as a security boundary against compromised or malicious page scripts.
 * - Uses textContent and safe DOM APIs exclusively (never innerHTML).
 * - Never touches API credentials, chrome.storage, or OpenRouter directly.
 * - Never modifies webpage content automatically; Accept invokes the caller's
 *   callback only after explicit user interaction.
 */
(function initNextWriteOverlay(globalObj) {
  'use strict';

  var HOST_ID = 'nextwrite-inline-overlay-host';
  var VIEWPORT_MARGIN = 12;
  var ANCHOR_GAP = 8;
  var DEFAULT_OVERLAY_WIDTH = 380;
  var DEFAULT_OVERLAY_HEIGHT = 280;
  var MAX_Z_INDEX = '2147483647';

  var OVERLAY_CSS = [
    ':host {',
    '  all: initial;',
    '  color-scheme: dark;',
    '  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;',
    '  font-size: 13px;',
    '  line-height: 1.5;',
    '  color: #f5f6f9;',
    '}',
    '*, *::before, *::after {',
    '  box-sizing: border-box;',
    '}',
    '@keyframes nw-overlay-in {',
    '  from { opacity: 0; transform: translateY(6px) scale(0.985); }',
    '  to { opacity: 1; transform: translateY(0) scale(1); }',
    '}',
    '.panel {',
    '  width: min(404px, calc(100vw - 24px));',
    '  max-height: calc(100vh - 24px);',
    '  overflow-y: auto;',
    '  border: 1px solid rgba(255, 255, 255, 0.14);',
    '  border-radius: 14px;',
    '  background-color: #13151d;',
    '  color: #f6f7fa;',
    '  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.08) inset, 0 22px 52px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.4);',
    '  display: flex;',
    '  flex-direction: column;',
    '  animation: nw-overlay-in 220ms cubic-bezier(0.22, 0.8, 0.2, 1) both;',
    '}',
    '.header {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  gap: 8px;',
    '  padding: 9px 12px;',
    '  background-color: #0b101c;',
    '  background-image: radial-gradient(ellipse 90% 130% at 18% 0%, rgba(23, 96, 245, 0.19), transparent 72%);',
    '  border-bottom: 1px solid rgba(255, 255, 255, 0.08);',
    '}',
    '.brand {',
    '  display: flex;',
    '  align-items: center;',
    '  gap: 8px;',
    '  min-width: 0;',
    '}',
    '.brand-badge {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  width: 20px;',
    '  height: 20px;',
    '  border-radius: 5px;',
    '  background-color: #1c1f29;',
    '  border: 1px solid rgba(255, 255, 255, 0.14);',
    '  color: #f6f7fa;',
    '  font-size: 11px;',
    '  font-weight: 700;',
    '  flex-shrink: 0;',
    '}',
    '.title {',
    '  margin: 0;',
    '  font-size: 13px;',
    '  font-weight: 600;',
    '  letter-spacing: -0.02em;',
    '  color: #f5f6f9;',
    '}',
    '.badge {',
    '  padding: 2px 8px;',
    '  border: 1px solid rgba(59, 130, 246, 0.3);',
    '  border-radius: 9999px;',
    '  background-color: rgba(7, 87, 248, 0.12);',
    '  color: #b7d1ff;',
    '  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;',
    '  font-size: 10.5px;',
    '  white-space: nowrap;',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '}',
    '.close-btn {',
    '  min-width: 24px;',
    '  min-height: 24px;',
    '  padding: 0 6px;',
    '  border: 1px solid rgba(255, 255, 255, 0.09);',
    '  border-radius: 9999px;',
    '  background-color: rgba(255, 255, 255, 0.04);',
    '  color: #8b90a0;',
    '  font-family: inherit;',
    '  font-size: 14px;',
    '  line-height: 1;',
    '  cursor: pointer;',
    '  transition: background-color 140ms cubic-bezier(0.2, 0.8, 0.2, 1), border-color 140ms cubic-bezier(0.2, 0.8, 0.2, 1), color 140ms cubic-bezier(0.2, 0.8, 0.2, 1);',
    '}',
    '.close-btn:hover {',
    '  background-color: rgba(255, 255, 255, 0.1);',
    '  border-color: rgba(255, 255, 255, 0.2);',
    '  color: #f5f6f9;',
    '}',
    '.section {',
    '  display: flex;',
    '  flex-direction: column;',
    '  gap: 4px;',
    '  padding: 10px 12px 0;',
    '}',
    '.section-head {',
    '  display: flex;',
    '  align-items: center;',
    '  gap: 6px;',
    '}',
    '.step-dot {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  width: 16px;',
    '  height: 16px;',
    '  border-radius: 9999px;',
    '  background-color: rgba(255, 255, 255, 0.09);',
    '  color: #c5c8d4;',
    '  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;',
    '  font-size: 9.5px;',
    '  font-weight: 600;',
    '}',
    '.step-dot-accent {',
    '  background-color: #0757f8;',
    '  color: #ffffff;',
    '}',
    '.label {',
    '  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;',
    '  font-size: 10px;',
    '  font-weight: 500;',
    '  color: #8a90a2;',
    '  text-transform: uppercase;',
    '  letter-spacing: 0.05em;',
    '}',
    '.text-box {',
    '  margin: 0;',
    '  padding: 6px 0 8px 10px;',
    '  max-height: 112px;',
    '  overflow-y: auto;',
    '  border: none;',
    '  border-left: 2px solid rgba(255, 255, 255, 0.12);',
    '  background-color: transparent;',
    '  color: #9ba0b2;',
    '  font-size: 12.5px;',
    '  line-height: 1.5;',
    '  white-space: pre-wrap;',
    '  word-break: break-word;',
    '}',
    '.text-box-improved {',
    '  padding: 8px 10px;',
    '  border-left: 2px solid #1a6bff;',
    '  border-radius: 0 8px 8px 0;',
    '  background-color: #1b1d26;',
    '  color: #f5f6f9;',
    '}',
    '.banner {',
    '  margin: 10px 12px 0;',
    '  padding: 8px 10px;',
    '  border: 1px solid rgba(255, 255, 255, 0.1);',
    '  border-radius: 8px;',
    '  background-color: #1b1d26;',
    '  color: #c2c5d0;',
    '  font-size: 12px;',
    '  line-height: 1.45;',
    '  word-break: break-word;',
    '}',
    '.banner-error {',
    '  border-color: #5d2832;',
    '  background-color: #251417;',
    '  color: #f8a8b2;',
    '}',
    '.banner-success {',
    '  border-color: #2c5238;',
    '  background-color: #152319;',
    '  color: #8ee5a8;',
    '}',
    '.note {',
    '  margin: 10px 12px 0;',
    '  font-size: 11px;',
    '  color: #f8d273;',
    '  padding: 7px 10px;',
    '  border: 1px solid #594321;',
    '  border-radius: 8px;',
    '  background-color: #221b11;',
    '}',
    '.actions {',
    '  margin-top: 12px;',
    '  display: grid;',
    '  grid-template-columns: 1.2fr 1fr 1fr 1fr;',
    '  gap: 6px;',
    '  padding: 10px 12px;',
    '  background-color: #0d0f15;',
    '  background-image: radial-gradient(rgba(255, 255, 255, 0.055) 1px, transparent 1px);',
    '  background-size: 12px 12px;',
    '  border-top: 1px solid rgba(255, 255, 255, 0.08);',
    '}',
    '.btn {',
    '  min-height: 30px;',
    '  padding: 0 10px;',
    '  border: 1px solid rgba(255, 255, 255, 0.11);',
    '  border-radius: 8px;',
    '  background-color: #20222b;',
    '  color: #e4e6ed;',
    '  font-family: inherit;',
    '  font-size: 12px;',
    '  font-weight: 500;',
    '  cursor: pointer;',
    '  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.05) inset;',
    '  transition: background-color 140ms cubic-bezier(0.2, 0.8, 0.2, 1), border-color 140ms cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 140ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 140ms cubic-bezier(0.2, 0.8, 0.2, 1);',
    '}',
    '.btn:hover:not(:disabled) {',
    '  background-color: #292c37;',
    '  border-color: rgba(255, 255, 255, 0.2);',
    '  color: #ffffff;',
    '}',
    '.btn:disabled {',
    '  opacity: 0.42;',
    '  cursor: not-allowed;',
    '}',
    '.btn-primary {',
    '  border: none;',
    '  background: linear-gradient(180deg, #1a6bff 0%, #0549d6 100%);',
    '  color: #ffffff;',
    '  font-weight: 600;',
    '  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.28) inset, 0 1px 2px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(28, 108, 255, 0.85);',
    '}',
    '.btn-primary:hover:not(:disabled) {',
    '  background: linear-gradient(180deg, #2f79ff 0%, #0e58eb 100%);',
    '  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.34) inset, 0 3px 10px rgba(7, 87, 248, 0.32), 0 0 0 1px #4285ff;',
    '}',
    '.btn:focus-visible, .close-btn:focus-visible {',
    '  outline: 2px solid #3b82f6;',
    '  outline-offset: 2px;',
    '}',
    '.panel::-webkit-scrollbar, .text-box::-webkit-scrollbar {',
    '  width: 6px;',
    '}',
    '.panel::-webkit-scrollbar-thumb, .text-box::-webkit-scrollbar-thumb {',
    '  background-color: rgba(255, 255, 255, 0.14);',
    '  border-radius: 9999px;',
    '}',
    '[hidden] {',
    '  display: none !important;',
    '}',
    '@media (max-width: 420px) {',
    '  .actions {',
    '    grid-template-columns: repeat(2, minmax(0, 1fr));',
    '  }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .panel { animation: none; }',
    '  .btn, .close-btn { transition: none; }',
    '}',
  ].join('\n');

  var activeInstance = null;

  function clamp(value, min, max) {
    if (max < min) {
      return min;
    }
    return Math.min(Math.max(value, min), max);
  }

  /**
   * Compute a clamped viewport position that avoids covering the selected text
   * rectangle when space permits.
   *
   * @param {{ top?: number, left?: number, right?: number, bottom?: number, width?: number, height?: number } | null | undefined} anchorRect
   * @param {{ width: number, height: number }} viewport
   * @param {{ width?: number, height?: number }} [overlaySize]
   * @returns {{ top: number, left: number }}
   */
  function computePosition(anchorRect, viewport, overlaySize) {
    var vw = viewport && typeof viewport.width === 'number' && viewport.width > 0 ? viewport.width : 1024;
    var vh = viewport && typeof viewport.height === 'number' && viewport.height > 0 ? viewport.height : 768;
    var ow = Math.min(
      overlaySize && typeof overlaySize.width === 'number' && overlaySize.width > 0
        ? overlaySize.width
        : DEFAULT_OVERLAY_WIDTH,
      Math.max(vw - VIEWPORT_MARGIN * 2, 160)
    );
    var oh = Math.min(
      overlaySize && typeof overlaySize.height === 'number' && overlaySize.height > 0
        ? overlaySize.height
        : DEFAULT_OVERLAY_HEIGHT,
      Math.max(vh - VIEWPORT_MARGIN * 2, 120)
    );

    var maxLeft = vw - ow - VIEWPORT_MARGIN;
    var maxTop = vh - oh - VIEWPORT_MARGIN;

    if (!anchorRect || typeof anchorRect.top !== 'number' || typeof anchorRect.left !== 'number') {
      return {
        left: clamp(vw - ow - VIEWPORT_MARGIN, VIEWPORT_MARGIN, maxLeft),
        top: clamp(VIEWPORT_MARGIN, VIEWPORT_MARGIN, maxTop),
      };
    }

    var anchorBottom = typeof anchorRect.bottom === 'number'
      ? anchorRect.bottom
      : anchorRect.top + (typeof anchorRect.height === 'number' ? anchorRect.height : 0);

    var spaceBelow = vh - anchorBottom - VIEWPORT_MARGIN - ANCHOR_GAP;
    var spaceAbove = anchorRect.top - VIEWPORT_MARGIN - ANCHOR_GAP;

    var preferredTop;
    if (spaceBelow >= oh || spaceBelow >= spaceAbove) {
      preferredTop = anchorBottom + ANCHOR_GAP;
    } else {
      preferredTop = anchorRect.top - oh - ANCHOR_GAP;
    }

    return {
      left: clamp(Math.round(anchorRect.left), VIEWPORT_MARGIN, maxLeft),
      top: clamp(Math.round(preferredTop), VIEWPORT_MARGIN, maxTop),
    };
  }

  function createEl(doc, tag, className, text) {
    var el = doc.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (typeof text === 'string') {
      el.textContent = text;
    }
    return el;
  }

  function removeOrphanHost(doc) {
    if (!doc || typeof doc.getElementById !== 'function') {
      return;
    }
    var existing = doc.getElementById(HOST_ID);
    if (existing && typeof existing.remove === 'function') {
      existing.remove();
    }
  }

  function destroyActiveOverlay() {
    if (activeInstance) {
      var prev = activeInstance;
      activeInstance = null;
      prev.destroy();
    }
  }

  function hasActiveOverlay() {
    return Boolean(activeInstance);
  }

  /**
   * Create and mount a new closed-Shadow-DOM inline preview overlay.
   * Automatically cleans up any previous active instance to avoid duplicates.
   *
   * @param {{
   *   originalText?: string,
   *   improvedText?: string,
   *   actionLabel?: string,
   *   canReplace?: boolean,
   *   anchorRect?: { top: number, left: number, right?: number, bottom?: number, width?: number, height?: number } | null,
   *   onAccept?: (text: string) => void,
   *   onCopy?: (text: string) => void,
   *   onDiscard?: () => void,
   *   onRetry?: () => void,
   *   onDestroy?: () => void,
   *   document?: Document,
   *   window?: Window
   * }} [options]
   */
  function createOverlay(options) {
    var opts = options || {};
    var win = opts.window || globalObj;
    var doc = opts.document || (win && win.document);

    if (!doc || !doc.body || typeof doc.createElement !== 'function') {
      throw new Error('Document body is unavailable for NextWrite overlay.');
    }

    // Prevent duplicate overlays when invoked repeatedly.
    destroyActiveOverlay();
    removeOrphanHost(doc);

    var state = {
      status: 'idle',
      originalText: typeof opts.originalText === 'string' ? opts.originalText : '',
      improvedText: typeof opts.improvedText === 'string' ? opts.improvedText : '',
      actionLabel: typeof opts.actionLabel === 'string' ? opts.actionLabel : '',
      canReplace: opts.canReplace !== false,
      errorMessage: '',
      destroyed: false,
    };

    var currentAnchorRect = opts.anchorRect || null;

    var host = createEl(doc, 'div');
    host.id = HOST_ID;
    host.setAttribute('data-nextwrite-ignore', 'true');
    host.style.position = 'fixed';
    host.style.zIndex = MAX_Z_INDEX;
    host.style.top = VIEWPORT_MARGIN + 'px';
    host.style.left = VIEWPORT_MARGIN + 'px';
    host.style.margin = '0';
    host.style.padding = '0';
    host.style.border = 'none';
    host.style.background = 'transparent';

    // Closed Shadow DOM is strictly for UI/CSS isolation, not a security boundary.
    var shadowRoot = host.attachShadow({ mode: 'closed' });

    var styleEl = createEl(doc, 'style', '', OVERLAY_CSS);

    var panel = createEl(doc, 'section', 'panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'NextWrite inline preview');

    var header = createEl(doc, 'div', 'header');
    var brand = createEl(doc, 'div', 'brand');
    var brandBadge = createEl(doc, 'span', 'brand-badge', 'N');
    brandBadge.setAttribute('aria-hidden', 'true');
    var titleEl = createEl(doc, 'h2', 'title', 'NextWrite');
    var actionBadge = createEl(doc, 'span', 'badge', state.actionLabel);
    actionBadge.hidden = !state.actionLabel;
    brand.appendChild(brandBadge);
    brand.appendChild(titleEl);
    brand.appendChild(actionBadge);

    var closeBtn = createEl(doc, 'button', 'close-btn', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Discard and close preview');

    header.appendChild(brand);
    header.appendChild(closeBtn);

    var feedbackBanner = createEl(doc, 'div', 'banner');
    feedbackBanner.setAttribute('role', 'status');
    feedbackBanner.setAttribute('aria-live', 'polite');
    feedbackBanner.hidden = true;

    var loadingBanner = createEl(doc, 'div', 'banner', 'Improving text...');
    loadingBanner.setAttribute('role', 'status');
    loadingBanner.setAttribute('aria-live', 'polite');
    loadingBanner.hidden = true;

    var originalSection = createEl(doc, 'div', 'section');
    var originalHead = createEl(doc, 'div', 'section-head');
    var originalNum = createEl(doc, 'span', 'step-dot', '1');
    originalNum.setAttribute('aria-hidden', 'true');
    var originalLabel = createEl(doc, 'span', 'label', 'Original');
    originalHead.appendChild(originalNum);
    originalHead.appendChild(originalLabel);
    var originalBox = createEl(doc, 'p', 'text-box', state.originalText);
    originalSection.appendChild(originalHead);
    originalSection.appendChild(originalBox);

    var improvedSection = createEl(doc, 'div', 'section');
    var improvedHead = createEl(doc, 'div', 'section-head');
    var improvedNum = createEl(doc, 'span', 'step-dot step-dot-accent', '2');
    improvedNum.setAttribute('aria-hidden', 'true');
    var improvedLabel = createEl(doc, 'span', 'label', 'Improved');
    improvedHead.appendChild(improvedNum);
    improvedHead.appendChild(improvedLabel);
    var improvedBox = createEl(doc, 'p', 'text-box text-box-improved', state.improvedText);
    improvedSection.appendChild(improvedHead);
    improvedSection.appendChild(improvedBox);
    improvedSection.hidden = !state.improvedText;

    var replaceNote = createEl(
      doc,
      'p',
      'note',
      'Inline replacement is unavailable for this selection. Copy the result instead.'
    );
    replaceNote.hidden = state.canReplace;

    var actions = createEl(doc, 'div', 'actions');

    var acceptBtn = createEl(doc, 'button', 'btn btn-primary', 'Accept');
    acceptBtn.type = 'button';
    acceptBtn.setAttribute('data-nw-action', 'accept');

    var copyBtn = createEl(doc, 'button', 'btn', 'Copy');
    copyBtn.type = 'button';
    copyBtn.setAttribute('data-nw-action', 'copy');

    var retryBtn = createEl(doc, 'button', 'btn', 'Retry');
    retryBtn.type = 'button';
    retryBtn.setAttribute('data-nw-action', 'retry');

    var discardBtn = createEl(doc, 'button', 'btn', 'Discard');
    discardBtn.type = 'button';
    discardBtn.setAttribute('data-nw-action', 'discard');

    actions.appendChild(acceptBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(retryBtn);
    actions.appendChild(discardBtn);

    panel.appendChild(header);
    panel.appendChild(feedbackBanner);
    panel.appendChild(loadingBanner);
    panel.appendChild(originalSection);
    panel.appendChild(improvedSection);
    panel.appendChild(replaceNote);
    panel.appendChild(actions);

    shadowRoot.appendChild(styleEl);
    shadowRoot.appendChild(panel);
    doc.body.appendChild(host);

    function syncButtons() {
      var isLoading = state.status === 'loading';
      var hasResult = state.improvedText.length > 0;
      acceptBtn.disabled = state.destroyed || isLoading || !hasResult || !state.canReplace;
      copyBtn.disabled = state.destroyed || isLoading || !hasResult;
      retryBtn.disabled = state.destroyed || isLoading;
      discardBtn.disabled = state.destroyed;
      replaceNote.hidden = state.canReplace;
    }

    function applyPosition(anchorRectOverride) {
      if (state.destroyed) {
        return;
      }
      if (anchorRectOverride !== undefined) {
        currentAnchorRect = anchorRectOverride;
      }
      var viewport = {
        width: typeof win.innerWidth === 'number' ? win.innerWidth : 1024,
        height: typeof win.innerHeight === 'number' ? win.innerHeight : 768,
      };
      var measured = typeof panel.getBoundingClientRect === 'function'
        ? panel.getBoundingClientRect()
        : null;
      var pos = computePosition(currentAnchorRect, viewport, measured);
      host.style.left = pos.left + 'px';
      host.style.top = pos.top + 'px';
    }

    function setFeedback(kind, message) {
      if (state.destroyed) {
        return;
      }
      if (!kind || !message) {
        feedbackBanner.hidden = true;
        feedbackBanner.textContent = '';
        feedbackBanner.className = 'banner';
        feedbackBanner.setAttribute('role', 'status');
        return;
      }
      feedbackBanner.textContent = message;
      feedbackBanner.className = 'banner banner-' + kind;
      feedbackBanner.setAttribute('role', kind === 'error' ? 'alert' : 'status');
      feedbackBanner.hidden = false;
      applyPosition();
    }

    function setLoading(message) {
      if (state.destroyed) {
        return;
      }
      state.status = 'loading';
      state.errorMessage = '';
      setFeedback(null);
      loadingBanner.textContent = typeof message === 'string' && message.trim()
        ? message
        : 'Improving text...';
      loadingBanner.hidden = false;
      improvedSection.hidden = true;
      syncButtons();
      applyPosition();
    }

    function setResult(improvedText) {
      if (state.destroyed) {
        return;
      }
      state.status = 'ready';
      state.errorMessage = '';
      state.improvedText = typeof improvedText === 'string' ? improvedText : '';
      loadingBanner.hidden = true;
      setFeedback(null);
      improvedBox.textContent = state.improvedText;
      improvedSection.hidden = state.improvedText.length === 0;
      syncButtons();
      applyPosition();
    }

    function setError(message) {
      if (state.destroyed) {
        return;
      }
      state.status = 'error';
      state.improvedText = '';
      state.errorMessage = typeof message === 'string' && message.trim()
        ? message
        : 'Something went wrong. Please try again.';
      loadingBanner.hidden = true;
      improvedBox.textContent = '';
      improvedSection.hidden = true;
      setFeedback('error', state.errorMessage);
      syncButtons();
      applyPosition();
    }

    function setCanReplace(canReplace) {
      if (state.destroyed) {
        return;
      }
      state.canReplace = Boolean(canReplace);
      syncButtons();
    }

    function setActionLabel(label) {
      if (state.destroyed) {
        return;
      }
      state.actionLabel = typeof label === 'string' ? label : '';
      actionBadge.textContent = state.actionLabel;
      actionBadge.hidden = !state.actionLabel;
    }

    function setOriginalText(text) {
      if (state.destroyed) {
        return;
      }
      state.originalText = typeof text === 'string' ? text : '';
      originalBox.textContent = state.originalText;
      applyPosition();
    }

    function handleAccept() {
      if (acceptBtn.disabled || state.destroyed) {
        return;
      }
      if (typeof opts.onAccept === 'function') {
        opts.onAccept(state.improvedText);
      }
    }

    function handleCopy() {
      if (copyBtn.disabled || state.destroyed) {
        return;
      }
      if (typeof opts.onCopy === 'function') {
        opts.onCopy(state.improvedText);
      }
    }

    function handleRetry() {
      if (retryBtn.disabled || state.destroyed) {
        return;
      }
      if (typeof opts.onRetry === 'function') {
        opts.onRetry();
      }
    }

    function handleDiscard() {
      if (state.destroyed) {
        return;
      }
      if (typeof opts.onDiscard === 'function') {
        opts.onDiscard();
      }
      destroy();
    }

    function handleKeyDown(event) {
      if (event && event.key === 'Escape') {
        handleDiscard();
      }
    }

    function handleViewportChange() {
      applyPosition();
    }

    acceptBtn.addEventListener('click', handleAccept);
    copyBtn.addEventListener('click', handleCopy);
    retryBtn.addEventListener('click', handleRetry);
    discardBtn.addEventListener('click', handleDiscard);
    closeBtn.addEventListener('click', handleDiscard);

    if (typeof doc.addEventListener === 'function') {
      doc.addEventListener('keydown', handleKeyDown);
    }
    if (typeof win.addEventListener === 'function') {
      win.addEventListener('resize', handleViewportChange);
      win.addEventListener('scroll', handleViewportChange, true);
    }

    function destroy() {
      if (state.destroyed) {
        return;
      }
      state.destroyed = true;

      acceptBtn.removeEventListener('click', handleAccept);
      copyBtn.removeEventListener('click', handleCopy);
      retryBtn.removeEventListener('click', handleRetry);
      discardBtn.removeEventListener('click', handleDiscard);
      closeBtn.removeEventListener('click', handleDiscard);

      if (typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('keydown', handleKeyDown);
      }
      if (typeof win.removeEventListener === 'function') {
        win.removeEventListener('resize', handleViewportChange);
        win.removeEventListener('scroll', handleViewportChange, true);
      }

      if (typeof host.remove === 'function') {
        host.remove();
      } else if (host.parentNode && typeof host.parentNode.removeChild === 'function') {
        host.parentNode.removeChild(host);
      }

      if (activeInstance === controller) {
        activeInstance = null;
      }

      syncButtons();

      if (typeof opts.onDestroy === 'function') {
        opts.onDestroy();
      }
    }

    var controller = Object.freeze({
      setLoading: setLoading,
      setResult: setResult,
      setError: setError,
      setFeedback: setFeedback,
      setCanReplace: setCanReplace,
      setActionLabel: setActionLabel,
      setOriginalText: setOriginalText,
      reposition: applyPosition,
      getState: function getState() {
        return {
          status: state.status,
          originalText: state.originalText,
          improvedText: state.improvedText,
          actionLabel: state.actionLabel,
          canReplace: state.canReplace,
          errorMessage: state.errorMessage,
          destroyed: state.destroyed,
        };
      },
      destroy: destroy,
    });

    activeInstance = controller;
    if (state.improvedText) {
      state.status = 'ready';
    }
    syncButtons();
    applyPosition();

    return controller;
  }

  var api = Object.freeze({
    HOST_ID: HOST_ID,
    computePosition: computePosition,
    createOverlay: createOverlay,
    destroyActiveOverlay: destroyActiveOverlay,
    hasActiveOverlay: hasActiveOverlay,
  });

  if (globalObj) {
    globalObj.NextWrite = globalObj.NextWrite || {};
    globalObj.NextWrite.overlay = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
