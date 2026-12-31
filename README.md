<div align="center">

<img src="extension/assets/icons/icon-128.png" alt="NextWrite logo" width="76" height="76" />

# NextWrite

**Write better. Stay in control.**

A lightweight, open-source Grammarly alternative for Chrome, powered by AI.

NextWrite is an open-source, privacy-first AI writing assistant for Chrome, independently developed by a solo developer. Fix grammar, rewrite sentences, adjust tone, shorten and expand text directly in the browser without leaving the page.

Bring your own OpenRouter API key and choose your preferred AI model. No telemetry, no unnecessary permissions and no complicated setup.

**Latest release: v0.1.1**

[![Version](https://img.shields.io/badge/version-v0.1.1-18181b?style=flat-square&labelColor=0f0f11)](https://github.com/sungjinwoo-monarch/NextWrite/releases/tag/v0.1.1)
[![License: MIT](https://img.shields.io/badge/license-MIT-18181b?style=flat-square&labelColor=0f0f11)](LICENSE)
[![Chrome Manifest V3](https://img.shields.io/badge/Chrome-Manifest_V3-18181b?style=flat-square&labelColor=0f0f11)](extension/manifest.json)
[![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla_JS-18181b?style=flat-square&labelColor=0f0f11)](#technology-stack)

[Features](#-features) · [How It Works](#how-it-works) · [Download](#-download-nextwrite) · [Privacy & Security](#-privacy-and-security) · [Architecture](docs/ARCHITECTURE.md)

</div>

> **Scope:** NextWrite focuses on fast, on-demand text improvement using your own OpenRouter model. It is not a full replacement for Grammarly (it does not provide always-on background proofreading, plagiarism checks, or shared team style guides).

---

## 🖼️ Product Preview

| Popup Editor | Popup Loading & Warning State |
| --- | --- |
| ![NextWrite popup editor](docs/screenshots/popup.png) | ![NextWrite popup loading and warning state](docs/screenshots/popup-loading.png) |
| Numbered `Draft` and `Improved` panels, action dock, `Tone` selector, **Copy** / **Replace**, and **Improve** action bar. | Missing-key warning banner with **Configure** shortcut, in-flight loading state, and **Cancel** control. |

| Settings Page | Inline Writing Assistant |
| --- | --- |
| ![NextWrite settings page](docs/screenshots/settings.png) | ![NextWrite inline writing assistant](docs/screenshots/inline-preview.png) |
| Masked local API key controls, custom OpenRouter model ID, default tone presets, and explicit storage disclosure. | Closed Shadow DOM preview comparing `Original` vs. `Improved` text with **Accept**, **Copy**, **Retry**, and **Discard**. |

*Screenshots show synthetic sample text with no real credentials. See [`docs/screenshots/README.md`](docs/screenshots/README.md) for capture dimensions and refresh steps.*

---

## ✨ Features

| Feature | Description |
| --- | --- |
| **Fix Grammar** | Correct grammar, spelling and sentence structure. |
| **Rewrite** | Rephrase text while preserving its meaning. |
| **Adjust Tone** | Change writing tone. |
| **Shorten** | Make writing more concise. |
| **Expand** | Add detail and improve sentence development using existing ideas. |
| **Popup Editor** | Transform text from the extension popup (`6,000`-character limit). |
| **Inline Assistant** | Improve selected text directly on webpages (`textarea`, text `input`, `contenteditable`). |
| **Keyboard Shortcut** | Open the inline assistant using `Ctrl+Shift+Y` (`Command+Shift+Y` on macOS). |
| **Sensitive Field Protection** | Avoid supported sensitive and ignored fields (`password`, `cc-*`, `data-nextwrite-ignore`). |
| **Preview Controls** | Accept, Copy, Retry and Discard — never overwrites text automatically. |

**Supported tones:** `Professional` · `Casual` · `Friendly` · `Formal` · `Concise`

---

## How It Works

NextWrite separates webpage interaction from API credentials. Content scripts handle selection capture and preview rendering only; the background service worker is the sole gateway to OpenRouter.

```mermaid
flowchart LR
    User["User"]
    Trigger["Chrome Popup / Context Menu / Ctrl+Shift+Y"]
    CS["Content Script"]
    DOM["DOM Adapter"]
    SW["Background Service Worker"]
    OR["OpenRouter API"]
    MP["Selected Model Provider"]
    Preview["Preview Overlay / Popup Result"]
    Approval["User Approval (Accept)"]
    Replace["Page Replacement"]

    User --> Trigger
    Trigger -->|"Popup flow"| SW
    Trigger -->|"Inline flow"| CS
    CS --> DOM
    DOM -->|"Selected text"| SW
    SW -->|"HTTPS POST"| OR
    OR --> MP
    MP -->|"Improved text"| OR
    OR --> SW
    SW --> Preview
    Preview --> Approval
    Approval -->|"Explicit click only"| Replace
    Replace --> DOM
```

- **No API key in content scripts:** Content scripts never read `chrome.storage.local` or call external endpoints directly.
- **Service worker gateway:** All OpenRouter requests run inside the background service worker with timeouts, error sanitization and sender validation.
- **Explicit approval required:** Page text is never replaced automatically. Clicking **Accept** re-checks that the field is still connected, non-sensitive and unchanged before updating it with React/Vue-compatible `input` and `change` events.

---

## Technology Stack

| Technology | Role |
| --- | --- |
| **Chrome Extension Manifest V3** | Runtime architecture using a module service worker and least-privilege permissions (`storage`, `activeTab`, `scripting`, `contextMenus`). |
| **HTML** | Semantic, accessible popup, options and local QA fixture markup. |
| **CSS** | Unified dark design system anchored to the inline assistant (`extension/shared/theme.css`): navy-tinted headers, hairline borders, dot-grid action docks, numbered step indicators, and system sans/mono typography with zero external font CDNs. |
| **Vanilla JavaScript** | Zero-build ES modules in extension pages/worker and classic IIFEs for on-demand content scripts. |
| **OpenRouter API** | HTTPS chat completions endpoint using your own API key and selected model ID. |
| **Chrome Storage API** | Device-local persistence via `chrome.storage.local` (never `chrome.storage.sync`). |
| **Node.js built-in test runner** | Zero-dependency automated tests via `node:test` and `node:assert/strict`. |
| **Git and GitHub** | Version control, issue tracking and public release distribution. |

---

## 📥 Download NextWrite

Download the latest packaged extension (`nextwrite-v0.1.1.zip`) from the official GitHub Release:

- **Latest Release:** [NextWrite `v0.1.1` on GitHub Releases](https://github.com/sungjinwoo-monarch/NextWrite/releases/tag/v0.1.1)
- **Repository:** [sungjinwoo-monarch/NextWrite](https://github.com/sungjinwoo-monarch/NextWrite)
- **Bug Reports & Support:** [GitHub Issues](https://github.com/sungjinwoo-monarch/NextWrite/issues)

### Manual Installation in Google Chrome

1. Download and extract **`nextwrite-v0.1.1.zip`** from the GitHub Release assets.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
5. Open NextWrite **Settings**, enter your own **OpenRouter API key** and preferred **model ID**, and click **Save Settings**.

> **Important:** NextWrite is currently installed manually from GitHub Releases (not yet available on the Chrome Web Store). Manual unpacked installations **do not receive automatic updates** — check the Releases page to download newer versions.

---

## 📦 Installation (From Source)

### Clone the repository (Windows PowerShell)

```powershell
git clone https://github.com/sungjinwoo-monarch/NextWrite.git
cd NextWrite
```

### Load in Google Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Select the **`extension/`** folder (not the repository root).
5. Open NextWrite **Settings** (from the popup button or **Details → Extension options**).
6. Add your own **OpenRouter API key**.
7. Enter your preferred OpenRouter **model ID** (pricing and availability depend on the model you choose).
8. Click **Save Settings**.

> You must provide your own OpenRouter API key and choose a model ID. NextWrite does not ship with a hardcoded key or assume any model is always free.

---

## 📖 Usage Guide

- **Popup Editor:** Click the NextWrite toolbar icon, paste or type up to `6,000` characters, choose an action (and a tone preset when **Tone** is selected), click **Improve**, then use **Copy** or **Replace**. Click **Cancel** anytime while a request is in flight.
- **Right-click Context Menu:** Select text on an `http://` or `https://` page, right-click → **NextWrite**, and pick **Fix Grammar**, **Rewrite**, **Adjust Tone** (5 presets), **Shorten** or **Expand**.
- **Keyboard Shortcut:** Select text and press **`Ctrl+Shift+Y`** (`Command+Shift+Y` on macOS). Rebind at `chrome://extensions/shortcuts` if another extension already uses it.
- **Review & Apply:** Compare **Original** and **Improved** text in the preview overlay. Click **Accept** to replace the selected text, **Copy** to place it on your clipboard without changing the page, **Retry** to regenerate, or **Discard** (`Esc`) to close and cancel active requests.
- **Read-only text:** Selections outside editable fields display the preview with **Accept** disabled so you can copy the result safely.

Restricted browser pages (`chrome://`, `edge://`, `chrome-extension://`, Chrome Web Store) block script injection; use the toolbar popup on those pages instead.

---

## 🔒 Privacy and Security

### Controls

- **Local API key storage:** Credentials and preferences are stored only in `chrome.storage.local` (never `chrome.storage.sync`). Saved keys are never pre-filled back into the Settings input.
- **Background-only API calls:** Only the background service worker communicates with `https://openrouter.ai/api/v1/chat/completions`, without sending active tab URLs, page titles or `HTTP-Referer` headers.
- **No telemetry:** No analytics, tracking, crash reporting or third-party project servers.
- **Minimal permissions:** Requests only `storage`, `activeTab`, `scripting`, `contextMenus` and `https://openrouter.ai/*`. No `<all_urls>` permission and no `web_accessible_resources`.
- **Sensitive-field exclusion:** Skips `<input type="password">`, `cc-*` and auth/OTP `autocomplete` fields, common payment/credential `name`/`id` tokens, non-prose input types (`email`, `tel`, `number`, etc.) and `data-nextwrite-ignore` elements/ancestors.
- **Explicit approval & safe rendering:** All dynamic output is rendered with `textContent`, `textarea.value` or `createTextNode` (never `innerHTML`). Page text changes only when you click **Accept**.

### Honest Limitations

- `chrome.storage.local` is **not encrypted** against local malware or another person with access to your unlocked OS profile.
- **Closed Shadow DOM** provides UI/CSS isolation, **not** a security boundary against malicious scripts running in the host page.
- Submitted text is sent to **OpenRouter** and forwarded to your selected **downstream model provider**. Data retention, logging and training policies vary by provider.
- Sensitive-field detection uses heuristics and is not guaranteed to catch every custom-named field. Do not send passwords, payment details or confidential data to third-party models.

See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md) for full details and vulnerability reporting.

---

## 📁 Project Structure

```text
NextWrite/
├── docs/                           # Architecture and screenshot guide
│   ├── ARCHITECTURE.md
│   └── screenshots/
│       ├── README.md
│       ├── inline-preview.png
│       ├── popup-loading.png
│       ├── popup.png
│       └── settings.png
├── extension/                      # Unpacked Chrome extension root
│   ├── manifest.json
│   ├── assets/icons/               # 16, 32, 48 and 128 px PNG icons
│   ├── background/                 # Service worker, OpenRouter client, prompts, menus
│   │   ├── browser-integration.js
│   │   ├── openrouter-client.js
│   │   ├── prompt-builder.js
│   │   └── service-worker.js
│   ├── content/                    # On-demand classic IIFE scripts
│   │   ├── content.js
│   │   ├── dom-adapter.js
│   │   └── overlay.js
│   ├── options/                    # Settings page
│   │   ├── options.html
│   │   ├── options.css
│   │   └── options.js
│   ├── popup/                      # Toolbar popup editor
│   │   ├── popup.html
│   │   ├── popup.css
│   │   └── popup.js
│   └── shared/                     # Constants, validation, storage, theme tokens
│       ├── constants.js
│       ├── messages.js
│       ├── settings.js
│       ├── storage.js
│       └── theme.css
├── tests/                          # Manual QA fixture and automated unit tests
│   ├── fixtures/
│   │   └── qa-page.html
│   └── unit/
│       ├── browser-integration.test.js
│       ├── dom-adapter.test.js
│       ├── inline-integration.test.js
│       ├── messages.test.js
│       ├── openrouter-client.test.js
│       ├── overlay.test.js
│       ├── popup.test.js
│       ├── prompt-builder.test.js
│       └── settings.test.js
├── .editorconfig
├── .gitignore
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── PRIVACY.md
├── README.md
└── SECURITY.md
```

---

## 🧪 Testing

Requires **Node.js 20+** (no `npm install` required).

```powershell
# Syntax-check all JavaScript files
Get-ChildItem -Recurse -File -Filter "*.js" | ForEach-Object { node --check $_.FullName }

# Run all unit tests
node --test tests/unit/*.test.js
```

**Recorded `v0.1.1` test result:**
- **87** passing tests
- **26** suites
- **0** failures
- **0** skipped tests

To test inline editing locally in Chrome, serve `tests/fixtures/` and open `http://localhost:8080/qa-page.html`:

```powershell
cd tests\fixtures
python -m http.server 8080
```

---

## 🗺️ Roadmap

### Available in `v0.1.1`
- Fix Grammar, Rewrite, Adjust Tone (5 presets), Shorten and Expand actions.
- Popup editor with live character counter, missing-key warning, loading/cancel states, **Copy**, and **Replace**.
- Inline selection assistant via context menu and `Ctrl+Shift+Y` (`Command+Shift+Y`).
- `<textarea>`, plain text `<input>` and `contenteditable` support with read-only Copy fallback.
- Local OpenRouter API key, custom model ID, and interactive default tone presets with honest local-storage disclosure.
- Sensitive-field exclusions, stale-selection protection and closed Shadow DOM preview.

### Possible Future Ideas *(not commitments)*
- Additional Chromium-based browser testing and compatibility improvements.
- More writing controls and user-defined prompt presets.
- Improved compatibility with complex rich-text and `<iframe>` editors.
- Additional model configuration options.

---

## 🤝 Contributing

Contributions, bug reports and thoughtful improvements are welcome.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for code conventions, zero-build rules and testing expectations before opening a pull request.
- Report bugs or suggest ideas in [GitHub Issues](https://github.com/sungjinwoo-monarch/NextWrite/issues).
- Report security vulnerabilities privately following [SECURITY.md](SECURITY.md).
- Keep changes focused, avoid unnecessary dependencies and ensure `node --test tests/unit/*.test.js` passes.

---

## 📄 License

Licensed under the [MIT License](LICENSE). Copyright © 2026 — independently developed open-source software.

---

<div align="center">

[Repository](https://github.com/sungjinwoo-monarch/NextWrite) · [Release `v0.1.1`](https://github.com/sungjinwoo-monarch/NextWrite/releases/tag/v0.1.1) · [Issues](https://github.com/sungjinwoo-monarch/NextWrite/issues) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

</div>
