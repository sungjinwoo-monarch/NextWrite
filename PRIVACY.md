# Privacy Policy

NextWrite is built by **NextLabs** with a minimal-data, user-controlled privacy model.

## What NextWrite Does Not Collect

- No analytics, telemetry, crash reporting, or tracking pixels.
- No NextLabs backend servers—NextWrite communicates directly from your browser to OpenRouter when you explicitly trigger a writing action (once AI integration is added in Milestone 3).
- No browsing history, active tab URLs, cookies, page metadata, or full-page DOM scraping.
- No automatic background transmission of typed text.

## Local Storage

- Your OpenRouter API key and preferences are stored strictly in `chrome.storage.local` on your device.
- NextWrite deliberately does **not** use `chrome.storage.sync`, so your API key is not replicated across Google cloud sync servers.
- Note that `chrome.storage.local` is not strongly encrypted against local malware or another person with access to your unlocked OS profile.

## OpenRouter & Downstream Provider Data Handling

When you trigger an AI action (starting in Milestone 3), your request follows a **three-hop path**:

1. **Your browser (NextWrite service worker)** sends only the text you explicitly selected or entered, the writing instruction, and your configured model ID over HTTPS to `https://openrouter.ai/api/v1/chat/completions`.
2. **OpenRouter** authenticates your API key, applies your account settings/routing rules, and forwards the prompt to a **downstream model provider** (for example, the provider hosting the model ID you selected).
3. **The downstream model provider** processes the prompt and returns the generated text back through OpenRouter to your browser.

### Important Caveats About Third-Party Processing

- **Dual policies apply:** Data retention, prompt logging, abuse monitoring, training opt-out, and geographic processing are governed by **both** OpenRouter's policies and the chosen **downstream model provider's** policies.
- **No NextWrite control downstream:** NextWrite cannot enforce zero-data-retention (ZDR) or guarantee how a downstream provider handles submitted text. Review OpenRouter's privacy settings (including provider routing and data-retention controls) and the terms of the model provider you select.
- **Configurable model:** Because NextWrite does not hardcode a free model, you remain in control of choosing a model and provider that fit your privacy requirements.
- **Sensitive content:** Do not submit passwords, payment details, API keys, regulated personal data, or confidential corporate information unless you have verified that your OpenRouter account settings and chosen downstream provider permit it.
- **No URL leakage:** NextWrite will never send the active website's URL, page title, or referrer context to OpenRouter.

## Permissions Rationale

- `storage`: Persist user-configured API key and preferences locally.
- `activeTab`: Temporary access to the current tab only when explicitly invoked by the user.
- `scripting`: Inject content scripts on demand for explicit shortcut/context-menu actions (Milestone 5).
- `contextMenus`: Provide right-click menu entries for selected text (Milestone 5).
- `https://openrouter.ai/*` (`host_permissions`): Permit HTTPS requests from the background service worker to OpenRouter's API (Milestone 3).

## Contact & Updates

This document will be updated alongside each milestone whenever data flows or permissions change. Review changes in [CHANGELOG.md](CHANGELOG.md).
