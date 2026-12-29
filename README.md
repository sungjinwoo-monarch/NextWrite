# NextWrite

An open-source, privacy-first AI writing assistant for Chrome built by **NextLabs**.

NextWrite is a lightweight Manifest V3 Chrome extension using plain HTML, CSS, and vanilla JavaScript with zero build step and zero runtime dependencies. Users bring their own OpenRouter API key and choose their own model ID—no hardcoded free models, no telemetry, and no broad website access.

> **Release candidate:** `v0.1.0` (Milestones 1–5 implemented and unit-tested). Live Chrome QA checklist is documented below.

## Features

- **Five writing actions:** Fix Grammar, Rewrite, Adjust Tone (`Professional`, `Casual`, `Friendly`, `Formal`, `Concise`), Shorten, and Expand.
- **Standalone popup editor:** Input box with live `6,000`-character counter, action/tone controls, loading & cancel states, plain-text result panel, **Copy Result**, and **Replace Input**.
- **Inline webpage assistant (on demand):** Invoke via right-click context menu on selected text or `Ctrl+Shift+Y` (`Command+Shift+Y` on macOS). Previews original vs. improved text inside a closed Shadow DOM overlay with **Accept**, **Copy**, **Retry**, and **Discard**.
- **Safe editing:** Supports `<textarea>`, plain text `<input>` (`text`, `search`, `url`), and `contenteditable` with React/Vue-compatible `input`/`change` event dispatch and read-only Copy fallback. Never overwrites text automatically.
- **Bring your own key & model:** Configure your OpenRouter API key, custom model ID, and default tone in Settings (`chrome.storage.local` only—never `chrome.storage.sync`).
- **Dark-first minimal UI:** Flat colors, crisp borders, zero gradients, zero decorative animations.

## Key Engineering & Security Principles

- **Least-privilege permissions:** `storage`, `activeTab`, `scripting`, `contextMenus`, and `https://openrouter.ai/*` only. No `<all_urls>`, no `tabs`, no `web_accessible_resources`.
- **Separated activation paths:** Toolbar popup (`action.default_popup`) is independent from the `open-nextwrite-inline` keyboard shortcut and context-menu injection.
- **Service-worker-only API gateway:** Content scripts and popup never read `chrome.storage.local` or call OpenRouter directly. Content scripts are permitted to send only `TRANSFORM_TEXT` and `CANCEL_REQUEST`.
- **Sensitive-field exclusions:** Skips `type="password"`, `cc-*`, auth/OTP `autocomplete`, payment/credential `name`/`id` tokens, and `data-nextwrite-ignore` elements/ancestors.
- **UI isolation disclaimer:** Closed Shadow DOM provides UI/CSS isolation only—not a security boundary against malicious host-page scripts.

## Project Structure

```text
NextWrite/
├── docs/
│   └── ARCHITECTURE.md
├── extension/              # Load this folder via chrome://extensions
│   ├── manifest.json
│   ├── assets/icons/       # 16, 32, 48, and 128 px PNG icons
│   ├── background/
│   │   ├── browser-integration.js
│   │   ├── openrouter-client.js
│   │   ├── prompt-builder.js
│   │   └── service-worker.js
│   ├── content/
│   │   ├── content.js
│   │   ├── dom-adapter.js
│   │   └── overlay.js
│   ├── options/
│   │   ├── options.html
│   │   ├── options.css
│   │   └── options.js
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.css
│   │   └── popup.js
│   └── shared/
│       ├── constants.js
│       ├── messages.js
│       ├── settings.js
│       ├── storage.js
│       └── theme.css
├── tests/
│   ├── fixtures/
│   │   └── qa-page.html    # Local manual QA fixture page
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

## Installation (Load Unpacked in Chrome)

1. Clone or download this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked**.
5. Select the `extension/` folder (`NextWrite/extension`, not the repository root).
6. Pin **NextWrite** from the toolbar extensions menu if desired.

## Configuration (OpenRouter API Key & Model)

1. Click the NextWrite toolbar icon → **Settings** (or `chrome://extensions` → **Details** → **Extension options**).
2. Enter your OpenRouter API key. Stored keys are never pre-filled back into the input and remain strictly in `chrome.storage.local` (note: browser local storage is not strongly encrypted against local malware or unlocked OS profile access).
3. Enter any valid OpenRouter **Model ID** (for example: `provider/model-name`). NextWrite does not hardcode a free model.
4. Select your **Default tone** and click **Save Settings**.

## Running Automated Checks

Requires Node.js 20+ (no `npm install` needed):

```bash
node --test tests/unit/*.test.js
```

To run the local QA page in Chrome:

```bash
cd tests/fixtures
python -m http.server 8080
```

Then open `http://localhost:8080/qa-page.html`.

## Troubleshooting

- **"Could not reach the background service worker" / "Receiving end does not exist":** Open `chrome://extensions` and click **Reload (↻)** on NextWrite (or Remove and Load unpacked `extension/` if an older worker registration is stuck). Check the **Errors** button on the card if present.
- **`Ctrl+Shift+Y` does nothing:** Check `chrome://extensions/shortcuts`—another extension may already claim `Ctrl+Shift+Y`. Reassign it there if needed.
- **Context menu or inline preview does not open:** Restricted browser pages (`chrome://`, `edge://`, `chrome-extension://`, Chrome Web Store) do not allow content-script injection; use the toolbar popup on those pages instead.
- **"The original text changed":** The field content mutated between selection capture and clicking **Accept**. Click **Copy** and paste manually.
- **HTTP 401 / 402 / 429 errors:** Verify your OpenRouter API key, account credits, or rate limit status on OpenRouter.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Privacy Policy](PRIVACY.md)
- [Security Policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © 2026 NextLabs
