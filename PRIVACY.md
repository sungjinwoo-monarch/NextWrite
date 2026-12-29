# Privacy Policy

NextWrite is built by **NextLabs** with a minimal-data, user-controlled privacy model.

## What NextWrite Does Not Collect

- No analytics, telemetry, crash reporting, or tracking pixels.
- No NextLabs backend servers—NextWrite communicates directly from your browser to OpenRouter only when you explicitly trigger a writing action.
- No browsing history, active tab URLs, cookies, page metadata, `HTTP-Referer` headers, or full-page DOM scraping.
- No automatic background transmission of typed text.

## Local Storage

- Your OpenRouter API key and preferences are stored strictly in `chrome.storage.local` on your device.
- NextWrite deliberately does **not** use `chrome.storage.sync`, so your API key is not replicated across Google cloud sync servers.
- **Important limitation:** `chrome.storage.local` is not strongly encrypted against local malware or another person with access to your unlocked OS profile.

## Sensitive & Ignored Form Fields

On web pages, NextWrite's DOM adapter skips:
- `<input type="password">`
- Fields with `autocomplete` containing `cc-*`, `current-password`, `new-password`, `one-time-code`, or `webauthn`
- Input/textarea `name` or `id` values matching common payment/credential tokens (`password`, `cvv`, `cvc`, `csc`, `cardNumber`, `creditCard`, `iban`, `routing`, `ssn`, `otp`, `pin`)
- Non-prose input types (`email`, `tel`, `number`, `hidden`, `checkbox`, `file`, etc.)
- Elements or ancestor containers marked with `data-nextwrite-ignore`

## OpenRouter & Downstream Provider Data Handling

When you trigger an AI action, your request follows a **three-hop path**:

1. **Your browser (NextWrite service worker)** sends only the text you explicitly selected or entered, the writing instruction, and your configured model ID over HTTPS to `https://openrouter.ai/api/v1/chat/completions`.
2. **OpenRouter** authenticates your API key, applies your account settings/routing rules, and forwards the prompt to a **downstream model provider** hosting the model ID you selected.
3. **The downstream model provider** processes the prompt and returns the generated text back through OpenRouter to your browser.

### Important Caveats About Third-Party Processing

- **Dual policies apply:** Data retention, prompt logging, abuse monitoring, training opt-out, and geographic processing are governed by **both** OpenRouter's policies and the chosen **downstream model provider's** policies.
- **No NextWrite control downstream:** NextWrite cannot enforce zero-data-retention (ZDR) or guarantee how a downstream provider handles submitted text. Review OpenRouter's privacy settings (including provider routing and data-retention controls) and the terms of the model provider you select.
- **Configurable model:** Because NextWrite does not hardcode a free model, you remain in control of choosing a model and provider that fit your privacy requirements.
- **Sensitive content:** Do not submit passwords, payment details, API keys, regulated personal data, or confidential corporate information unless you have verified that your OpenRouter account settings and chosen downstream provider permit it.
- **No URL leakage:** NextWrite never sends the active website's URL, page title, or referrer context to OpenRouter.

## Permissions Rationale

- `storage`: Persist user-configured API key and preferences locally.
- `activeTab`: Grant temporary access to the active tab only when explicitly invoked by the user.
- `scripting`: Inject content scripts on demand for explicit shortcut or context-menu actions.
- `contextMenus`: Provide right-click menu entries for selected text.
- `https://openrouter.ai/*` (`host_permissions`): Permit HTTPS requests from the background service worker to OpenRouter's API.

## Updates

Review changes across releases in [CHANGELOG.md](CHANGELOG.md).
