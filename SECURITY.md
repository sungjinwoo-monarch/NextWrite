# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in NextWrite, please **do not** open a public issue containing exploit details, credentials, or user data.

Report vulnerabilities privately through **GitHub Security Advisories** on the repository:

https://github.com/sungjinwoo-monarch/NextWrite/security/advisories/new

If private security advisories are not enabled on the repository yet, open a minimal issue at https://github.com/sungjinwoo-monarch/NextWrite/issues requesting a private contact channel—without posting exploit steps, proof-of-concept payloads, or secrets.

## Security Model & Known Boundaries

### 1. API Keys & Secrets
- Never hardcode API keys, tokens, or `.env` secrets in the repository.
- User-supplied OpenRouter API keys are stored only in `chrome.storage.local` (never `chrome.storage.sync`), never logged to console, never pre-filled back into the Options DOM, and never accessible to content scripts or host web pages.
- **Limitation:** Browser extension local storage relies on OS/browser profile isolation and is not encrypted against malware running with the user's OS privileges or another person with access to an unlocked profile.

### 2. Closed Shadow DOM Is UI Isolation, Not a Security Boundary
- The inline preview overlay (`extension/content/overlay.js`) uses a **closed Shadow DOM** to prevent host-page stylesheets and casual DOM queries from breaking layout or styling.
- **Closed Shadow DOM is NOT a security boundary.** Malicious or compromised host-page JavaScript running in the same page context can monkey-patch DOM APIs (`attachShadow`, `Element.prototype`, etc.) or inspect text present in the page's own fields.
- Therefore, NextWrite never stores secrets (such as API keys) inside content scripts or Shadow DOM nodes, and never treats content-script UI state as trusted.

### 3. Strict Message Validation & Sender Isolation
All runtime messages are validated in `extension/shared/messages.js` and `extension/background/service-worker.js`:
- **No `onMessageExternal`:** Web pages cannot message the background service worker directly.
- **`GET_STATUS` is `EXTENSION_ONLY`:** Restricted to popup/options (`chrome-extension://<id>/`, no `sender.tab`) and returns only non-secret booleans/metadata.
- **Content-script allowlist:** Injected content scripts may send only `TRANSFORM_TEXT` and `CANCEL_REQUEST`, and only from a valid numeric `tab.id >= 0` on an `http(s)` URL.
- **Outbound-only trigger:** `INLINE_TRIGGER` is rejected if sent inbound to the service worker, and `content.js` accepts it only when `sender.id === runtime.id && !sender.tab`.
- **Owner-scoped cancellation:** In-flight requests are tracked by `ownerKey` (`tab:<id>` vs. `extension`) so one tab cannot cancel another tab's or the popup's request.
- **Size & schema enforcement:** Message types, action IDs, tone presets, character counts (`6,000` input / `24,000` output), and UTF-8 byte sizes (`32,768` request / `262,144` response) are strictly enforced.

### 4. XSS & Prompt-Injection Defenses
- All dynamic text and AI responses are rendered exclusively using `textContent`, `textarea.value`, or `createTextNode`—never `innerHTML`, `outerHTML`, or `eval`.
- Extension pages rely on Manifest V3's strict default Content Security Policy and execute no remotely hosted code.
- No `web_accessible_resources` are declared, minimizing page-level extension fingerprinting.
- `extension/background/prompt-builder.js` wraps user text in per-request delimiter tags and instructs the model to treat it strictly as untrusted data. Because LLMs cannot guarantee 100% prompt-injection immunity, NextWrite **never** replaces webpage text automatically—explicit user preview and **Accept** are always required.

### 5. Sensitive Form Fields & Third-Party Processing
- `extension/content/dom-adapter.js` skips `<input type="password">`, `cc-*` and auth/OTP `autocomplete` fields, common payment/credential `name`/`id` tokens, non-prose input types (`email`, `tel`, `number`, etc.), and elements/ancestors marked with `data-nextwrite-ignore`.
- Sensitivity heuristics cannot detect every custom-named sensitive field, and a read-only selection whose start and end sit outside an ignored element may not detect an ignored descendant.
- NextWrite sends user-submitted text to OpenRouter (`https://openrouter.ai/api/v1/chat/completions`), which routes it to the selected downstream model provider. NextWrite does not control downstream retention, logging, or training policies.

### 6. Host Permission Scope
- `extension/manifest.json` requests `https://openrouter.ai/*` in `host_permissions` so the background service worker can reach OpenRouter's Chat Completions API. No broad `<all_urls>` host permission is declared.

## Automated Security Test Coverage
- Sender context, schema, and UTF-8/character limits (`tests/unit/messages.test.js`)
- Local-only storage and API key error sanitization (`tests/unit/settings.test.js`)
- Prompt-injection boundary isolation (`tests/unit/prompt-builder.test.js`)
- Malformed/empty/oversized AI responses and secret-leak checks (`tests/unit/openrouter-client.test.js`)
- Sensitive field exclusions and `createTextNode` XSS safety (`tests/unit/dom-adapter.test.js`)
- Closed Shadow DOM and `innerHTML` prohibition (`tests/unit/overlay.test.js`)
- Content-script sender allowlist, cross-tab cancel isolation, and duplicate injection guards (`tests/unit/inline-integration.test.js`)
