# Changelog

All notable changes to **NextWrite** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.1.1] - 2026-12-31

Patch release bundling the unified UI redesign, updated README screenshots, and Chrome Web Store privacy/security documentation updates.

### Changed
- **Unified Dark UI Redesign:** Redesigned the toolbar popup, settings page, and closed Shadow DOM inline assistant (`extension/shared/theme.css`, `popup.{html,css,js}`, `options.{html,css,js}`, `overlay.js`) with numbered step indicators, navy-tinted header strips, dot-grid action docks, sliding pill indicators, interactive default tone presets, and consistent button/warning hierarchy.
- **User-Facing Privacy Disclosures:** Added concise OpenRouter and downstream model provider transmission notices inside the popup (`extension/popup/popup.html`) and Settings privacy list (`extension/options/options.html`).
- **Documentation & Release Prep:**
  - Updated `README.md` with real product screenshots (`docs/screenshots/`), download/manual-installation instructions, and independent solo-developer positioning.
  - Updated `PRIVACY.md` and `SECURITY.md` with Chrome Web Store Limited Use details, accurate `X-Title: NextWrite` header disclosure, downstream provider caveats, and `sungjinwoo-monarch/NextWrite` links.
  - Added `docs/CHROME_WEB_STORE_SUBMISSION.md`.
- Bumped extension version to `0.1.1` in `extension/manifest.json` and `extension/shared/constants.js`.

## [0.1.0] - 2026-12-29

First release candidate combining Milestones 1–5.

### Added
- **Repository & Extension Skeleton (Milestone 1):**
  - Open-source foundation (`LICENSE` MIT, `.gitignore`, `.editorconfig`, `README.md`, `PRIVACY.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`).
  - Manifest V3 extension skeleton with least-privilege permissions (`storage`, `activeTab`, `scripting`, `contextMenus`, and `https://openrouter.ai/*`), zero `web_accessible_resources`, and generated dark-first PNG icons (`16`, `32`, `48`, `128`).
  - Shared modules (`constants.js`, `messages.js`, `storage.js`, `theme.css`).
- **Settings & Configuration (Milestone 2):**
  - Dark-first responsive Options page (`extension/options/options.{html,css,js}`) with OpenRouter API key entry (never pre-filled into DOM, wiped/masked on save/clear/`pagehide`), Show/Hide toggle, inline Clear API Key confirmation (`Escape` cancels), custom model ID (empty allowed), default tone selector, and local-storage privacy disclosures.
  - Pure validation helpers in `extension/shared/settings.js`.
- **AI Engine & OpenRouter Integration (Milestone 3):**
  - Modular prompt builder (`extension/background/prompt-builder.js`) supporting `grammar`, `rewrite`, `tone`, `shorten`, and `expand` with per-request delimiter boundaries isolating untrusted user text.
  - OpenRouter Chat Completions client (`extension/background/openrouter-client.js`) with `AbortController` 30-second timeout, cancellation, sanitized HTTP/network/timeout/JSON error mapping, and response validation.
  - Service worker message handler (`extension/background/service-worker.js`) with `GET_STATUS` (metadata only, never API key), `TRANSFORM_TEXT`, and best-effort `CANCEL_REQUEST`.
- **Popup Writing Workflow (Milestone 4):**
  - Compact dark-first popup UI (`extension/popup/popup.{html,css,js}`) with `6,000`-char counter, five writing actions, tone selector, loading/cancel controls, plain-text result panel, **Copy Result**, **Replace Input**, and **Settings** shortcut.
- **Inline Writing Assistant (Milestone 5):**
  - Selection context menu and dedicated `open-nextwrite-inline` shortcut (`Ctrl+Shift+Y` / `Command+Shift+Y`) with serialized duplicate-free registration (`extension/background/browser-integration.js`).
  - On-demand `chrome.scripting.executeScript` injection (`dom-adapter.js`, `overlay.js`, `content.js`) with per-tab duplicate-trigger suppression.
  - Classic IIFE DOM adapter (`extension/content/dom-adapter.js`) for `<textarea>`, plain text `<input>`, and `contenteditable` with React/Vue-compatible events, sensitive-field exclusions, read-only fallback, and stale-selection checks.
  - Closed Shadow DOM inline preview (`extension/content/overlay.js`) using `textContent` only with **Accept**, **Copy**, **Retry**, and **Discard**.
  - Content coordinator (`extension/content/content.js`) with single-registration idempotency, sender validation, cancellation, retry, copy, and explicit Accept replacement.
  - Tightened sender validation and owner-scoped request cancellation (`tab:<id>` vs. `extension`) across `messages.js` and `service-worker.js`.
  - Local manual QA fixture page (`tests/fixtures/qa-page.html`).
- **Automated Tests:** Zero-dependency `node:test` suites covering browser integration, DOM adapter, inline integration, message validation, OpenRouter client, overlay, popup, prompt builder, settings, and storage.

### Changed
- Consolidated duplicated web-URL validation (`isWebUrl` in `extension/shared/messages.js`, re-exported as `isInjectableUrl` in `extension/background/browser-integration.js`).
- Updated stale Milestone 2 wording in `extension/options/options.html` privacy notes to reflect active v0.1.0 behavior.
