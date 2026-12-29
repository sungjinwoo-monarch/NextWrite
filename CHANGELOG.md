# Changelog

All notable changes to **NextWrite** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added (Milestone 4 — Popup Writing Workflow)
- Compact, dark-first popup writing interface (`extension/popup/popup.{html,css,js}`) with input editor, live `6,000`-character counter, five actions (`Grammar`, `Rewrite`, `Tone`, `Shorten`, `Expand`), tone selector (`Professional`, `Casual`, `Friendly`, `Formal`, `Concise`), loading/cancel controls, plain-text result panel, `Copy Result`, `Replace Input`, and `Settings` shortcut.
- Controller wired strictly to the existing service-worker message contract (`GET_STATUS`, `TRANSFORM_TEXT`, `CANCEL_REQUEST`) with unique `requestId`s, duplicate-submission prevention, stale-result clearing on input edit, and Clipboard API fallback handling.
- Unit tests in `tests/unit/popup.test.js` covering popup state, actions, tones, validation, errors, cancellation, stale responses, copy, and replace.

### Added (Milestone 3 — AI Engine & OpenRouter Integration)
- Modular prompt builder (`extension/background/prompt-builder.js`) covering `grammar`, `rewrite`, `tone`, `shorten`, and `expand`, using per-request delimiter boundaries to isolate untrusted user text.
- OpenRouter Chat Completions client (`extension/background/openrouter-client.js`) with `AbortController` 30-second timeout, caller cancellation, HTTP error mapping (`401`, `402`, `403`, `429`, `400`, `404`, `5xx`), response size/JSON/schema validation, and sanitized errors.
- Updated MV3 service worker (`extension/background/service-worker.js`) with `createMessageHandler`, extension-only sender validation, payload/size validation, `GET_STATUS` (metadata only, never API key), `TRANSFORM_TEXT`, and best-effort `CANCEL_REQUEST`.
- Added unit tests in `tests/unit/prompt-builder.test.js` and `tests/unit/openrouter-client.test.js` using mocked `fetch`.
- Added AI/HTTP/network error codes and `MAX_OUTPUT_CHARS` / `MAX_RESPONSE_BYTES` limits to `extension/shared/constants.js`.

### Added (Milestone 2 — Settings & Configuration)
- Dark-first, responsive, accessible Options page (`extension/options/options.{html,css,js}`):
  - OpenRouter API key input with Show/Hide toggle (`aria-pressed`), never pre-filled with stored keys, cleared and re-masked on save, clear, and `pagehide`.
  - Inline Clear API Key confirmation flow with `Escape` support.
  - Custom OpenRouter model ID input (empty allowed when unconfigured; no hardcoded free model).
  - Default tone selector (`Professional`, `Casual`, `Friendly`, `Formal`, `Concise`).
  - Field-level validation, status/error banners, and honest `chrome.storage.local` privacy notes.
- Pure validation helpers in `extension/shared/settings.js` (`validateApiKeyInput`, `validateModelId`, `validateTone`, `validateSettingsForm`).
- Semantic flat status tokens added to `extension/shared/theme.css`.
- Unit and storage-mock tests in `tests/unit/settings.test.js`.

### Changed
- Updated popup footer button label from `Options placeholder` to `Settings`.
- Added `MAX_API_KEY_CHARS` and settings validation error codes to `extension/shared/constants.js`.

## [0.1.0] - 2026-12-29

### Added (Milestone 1 — Repository & Extension Skeleton)
- Open-source repository foundation: `LICENSE` (MIT), `.gitignore`, `.editorconfig`, `README.md`, `PRIVACY.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and `docs/ARCHITECTURE.md`.
- Manifest V3 extension skeleton under `extension/` with least-privilege permissions (`storage`, `activeTab`, `scripting`, `contextMenus`, and `https://openrouter.ai/*` host permission).
- Generated monochrome dark-first PNG icons in `16x16`, `32x32`, `48x48`, and `128x128` sizes.
- Shared modules:
  - `extension/shared/constants.js` (configurable model policy with no hardcoded free model, limits, error codes).
  - `extension/shared/messages.js` (sender context, payload schema, and UTF-8/character size validation).
  - `extension/shared/storage.js` (local-only `chrome.storage.local` wrapper).
  - `extension/shared/theme.css` (dark-first design tokens, no gradients or unnecessary animations).
- Minimal loadable shells for `background/service-worker.js`, `popup/`, and `options/`.
- Zero-dependency unit tests in `tests/unit/messages.test.js` covering sender, payload, and input-limit validation.
