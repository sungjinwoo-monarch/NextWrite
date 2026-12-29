# Architecture Overview

NextWrite is a zero-build Chrome Extension (Manifest V3) built by **NextLabs**.

## Components

| Component | Runtime Context | Module Format | Role |
| --- | --- | --- | --- |
| Background Service Worker | Extension origin (ephemeral) | ES Module | Single gateway for AI requests, lifecycle listeners, and future context-menu/shortcut routing |
| Popup UI | Extension origin | ES Module | Standalone toolbar writing tool (Milestone 4); separate from content-script injection |
| Options Page | Extension origin | ES Module | Configure API key, model ID, and preferences (Milestone 2) |
| Content Scripts | Host page (injected on demand) | Classic IIFEs (Milestone 5) | Read/preview/replace editable field text via explicit user invocation |
| Shared Modules | Imported by extension contexts | ES Module | Constants, storage wrapper, message validation, theme tokens |

## Key Design Decisions

1. **Configurable Model (No Hardcoded Free Model):**
   `DEFAULT_MODEL` in `extension/shared/constants.js` is intentionally empty (`""`). Users supply any OpenRouter model ID they choose in Options (Milestone 2). NextWrite does not assume or depend on any free-tier model.

2. **Separated Activation Paths:**
   - **Toolbar icon click** opens `extension/popup/popup.html` via `action.default_popup`. It does **not** inject content scripts into the page.
   - **Keyboard shortcut** (future dedicated command, never `_execute_action`) and **context-menu click** (Milestone 5) will trigger on-demand injection via `activeTab` + `scripting`.

3. **Closed Shadow DOM Scope:**
   When inline UI is added in Milestone 5, closed Shadow DOM will be used strictly for **UI and CSS isolation** from host pages—not as a security boundary. No secrets or trusted state ever enter content scripts.

4. **Strict Runtime Message Validation:**
   Every message entering the background service worker will be checked by `extension/shared/messages.js`:
   - Sender origin (`sender.id === chrome.runtime.id`) and context restrictions (extension-page-only vs. content-script-allowed).
   - Message type allowlist and strict payload field validation.
   - Character count and UTF-8 byte-size limits.

5. **Zero `web_accessible_resources`:**
   Content scripts in Milestone 5 will use classic IIFE scripts instead of dynamic ES module imports so no extension files need to be exposed to host web pages.

6. **Local-Only Credential Storage:**
   `chrome.storage.local` stores the OpenRouter API key and settings locally. `chrome.storage.sync` is intentionally avoided.

## Planned Validation & Test Matrix

- **Milestone 1:** Sender context validation, message schema validation, character & UTF-8 byte limits.
- **Milestone 3:** OpenRouter client error mapping, prompt building, and malformed AI response handling.
- **Milestone 5:** Sensitive field exclusion (`password`, `cc-*`, `data-nextwrite-ignore`) and DOM replacement behavior.
