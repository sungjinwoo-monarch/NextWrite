# NextWrite

An open-source, privacy-first AI writing assistant for Chrome built by **NextLabs**.

NextWrite is a lightweight Manifest V3 Chrome extension using plain HTML, CSS, and vanilla JavaScript with zero build step. Users bring their own OpenRouter API key and choose their own model—no hardcoded free models, no telemetry, no broad website access.

> **Status:** Milestone 4 (Popup Writing Workflow). On-demand content-script interaction and inline page preview are planned for Milestone 5.

## Key Principles

- **Manifest V3, zero build:** Native ES modules in the service worker, popup, and options page; classic IIFE scripts planned for on-demand content scripts (no `web_accessible_resources`).
- **Least-privilege access:** No `<all_urls>` host permission. Content scripts will be injected only after explicit user action via keyboard shortcut or context menu.
- **Separated activation paths:** Toolbar popup activation (`action.default_popup`) is kept strictly separate from keyboard shortcut and context-menu injection.
- **User-configured model & key:** Bring your own OpenRouter API key and specify any OpenRouter model ID. NextWrite does not depend on any hardcoded free model.
- **Strict message validation:** Sender context, message schemas, and UTF-8/character request sizes are validated before processing.
- **UI isolation disclaimer:** Closed Shadow DOM will be used solely for CSS/UI isolation—not as a security boundary against a compromised or malicious host page.
- **Dark-first minimal UI:** Solid flat colors, crisp borders, zero gradients, and no unnecessary animations.

## Folder Structure

```text
NextWrite/
├── docs/
│   └── ARCHITECTURE.md
├── extension/              # Load this folder via chrome://extensions
│   ├── manifest.json
│   ├── assets/icons/       # 16, 32, 48, and 128 px PNG icons
│   ├── background/
│   │   ├── openrouter-client.js
│   │   ├── prompt-builder.js
│   │   └── service-worker.js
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
│   └── unit/
│       ├── messages.test.js
│       ├── openrouter-client.test.js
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

## Loading Locally in Chrome

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the `extension/` folder inside this repository (`NextWrite/extension`).
5. Click the NextWrite toolbar icon to open the Milestone 1 popup shell.

## Running Checks

Requires Node.js 20+ (no `npm install` needed):

```bash
node --test tests/unit/*.test.js
```

## Milestones

- [x] **Milestone 1:** Repository & extension skeleton, icons, shared modules, docs, and message validation tests
- [x] **Milestone 2:** Options page (API key, configurable model ID, default tone, validation, and storage tests)
- [x] **Milestone 3:** Background service worker, OpenRouter client, prompt builder, and malformed response tests
- [x] **Milestone 4:** Popup UI for all five writing actions, cancellation, copy/replace, and controller tests
- [ ] **Milestone 5:** On-demand content script, inline preview, sensitive-field tests, and separate shortcut/context-menu injection
- [ ] **Milestone 6:** Polish, CI validation workflow, and public release prep

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Privacy](PRIVACY.md)
- [Security](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © 2026 NextLabs
