# Architecture Overview

NextWrite (`v0.1.0`) is a zero-build Chrome Extension (Manifest V3) built by **NextLabs**.

## Components

| Component | Runtime Context | Module Format | Role |
| --- | --- | --- | --- |
| Background Service Worker | Extension origin (ephemeral) | ES Module | Single gateway for OpenRouter API requests, message routing, and lifecycle hooks |
| Browser Integration | Extension origin | ES Module | Context-menu definitions, duplicate-free registration, `Ctrl+Shift+Y` command handler, and on-demand script injection |
| OpenRouter Client & Prompt Builder | Extension origin | ES Module | Prompt construction with per-request boundaries, `AbortController` timeouts, HTTP/network/JSON error mapping, response validation |
| Popup UI | Extension origin | ES Module | Standalone toolbar writing tool; separate from content-script injection |
| Options Page | Extension origin | ES Module | Configure OpenRouter API key, custom model ID, and default tone |
| DOM Adapter | Host page (injected on demand) | Classic IIFE | Selection capture, sensitive-field exclusion, React/Vue-compatible replacement |
| Inline Preview Overlay | Host page (injected on demand) | Classic IIFE | Closed Shadow DOM preview UI (`Accept`, `Copy`, `Retry`, `Discard`) |
| Content Coordinator | Host page (injected on demand) | Classic IIFE | Idempotent listener coordinating DOM adapter, overlay, and service worker messaging |
| Shared Modules | Extension origin | ES Module | Constants, storage wrapper, settings validation, message validation, theme tokens |

## Key Design Decisions

1. **Configurable Model (No Hardcoded Free Model):**
   `DEFAULT_MODEL` in `extension/shared/constants.js` is intentionally empty (`""`). Users supply any OpenRouter model ID they choose in Options.

2. **Separated Activation Paths:**
   - **Toolbar icon click** opens `extension/popup/popup.html` via `action.default_popup`. It does **not** inject content scripts.
   - **Keyboard shortcut** (`open-nextwrite-inline`, `Ctrl+Shift+Y` / `Command+Shift+Y` — never `_execute_action`) and **context-menu click** trigger on-demand injection via `activeTab` + `scripting` (`dom-adapter.js`, `overlay.js`, `content.js` in exact order).

3. **Closed Shadow DOM Scope:**
   Closed Shadow DOM provides **UI and CSS isolation** from host pages—not a security boundary. No secrets or trusted state enter content scripts.

4. **Strict Runtime Message Validation & Request Ownership:**
   Every message entering the background service worker is checked by `extension/shared/messages.js` and `extension/background/service-worker.js`:
   - `GET_STATUS` is restricted to `EXTENSION_ONLY` (popup/options).
   - `TRANSFORM_TEXT` and `CANCEL_REQUEST` permit `EXTENSION_OR_CONTENT`, verifying `sender.id === chrome.runtime.id`, non-negative integer `tab.id`, and `http(s)` URL for content scripts.
   - `INLINE_TRIGGER` is outbound-only (background → active tab) and validated inside `content.js` (`sender.id === runtime.id && !sender.tab`).
   - In-flight request cancellation is scoped by owner (`tab:<id>` vs. `extension`) so one tab cannot cancel another tab's or the popup's request.

5. **Zero `web_accessible_resources`:**
   Content scripts use classic IIFE scripts instead of dynamic ES module imports so no extension files are exposed to host web pages. Because classic IIFEs cannot import ES modules, `content.js` mirrors only the minimal message-type and size-limit constants.

6. **Local-Only Credential Storage:**
   `chrome.storage.local` stores the OpenRouter API key and settings locally. `chrome.storage.sync` is intentionally avoided.

## Message Flow

```text
Popup (ES Module) ──GET_STATUS / TRANSFORM_TEXT / CANCEL_REQUEST──▶ Service Worker ──HTTPS──▶ OpenRouter ──▶ Downstream Model Provider

Context Menu / Ctrl+Shift+Y ──▶ Browser Integration ──executeScript + INLINE_TRIGGER──▶ Content Script
Content Script ──TRANSFORM_TEXT / CANCEL_REQUEST──▶ Service Worker ──HTTPS──▶ OpenRouter ──▶ Downstream Model Provider
```

## Automated Test Matrix

All suites run via `node --test tests/unit/*.test.js`:
- `messages.test.js`: Sender context, message schema, UTF-8/character limits.
- `settings.test.js`: API key/model/tone validation and `chrome.storage.local` persistence.
- `prompt-builder.test.js`: Five actions, five tones, prompt-injection boundary tags.
- `openrouter-client.test.js`: Mocked `fetch` HTTP/network/timeout/malformed-response tests, leak checks, and service-worker routing.
- `popup.test.js`: Popup initialization, validation, actions, errors, cancellation, copy, and replace.
- `browser-integration.test.js`: Manifest contract, context menus, duplicate-free registration, shortcut, restricted URLs.
- `dom-adapter.test.js`: Textarea/input/contenteditable capture & replacement, sensitive-field exclusions, lost selections.
- `overlay.test.js`: Positioning, closed Shadow DOM, `innerHTML` prohibition, states, callbacks, duplicate cleanup.
- `inline-integration.test.js`: Injection ordering, sender allowlist, cross-tab cancel isolation, Accept/Copy/Discard/Retry, clipboard failures, duplicate request rejection.
