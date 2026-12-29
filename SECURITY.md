# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in NextWrite, please **do not** open a public issue containing exploit details or secrets. Report it privately through GitHub Security Advisories on the NextLabs/NextWrite repository once published, or contact the maintainer directly.

## Security Model & Known Boundaries

### 1. API Keys & Secrets
- Never hardcode API keys, tokens, or `.env` secrets in the repository.
- User-supplied OpenRouter API keys are stored only in `chrome.storage.local` (never `chrome.storage.sync`), never logged to console, and never accessible to content scripts or host web pages.
- **Limitation:** Browser extension local storage relies on OS/browser profile isolation and does not protect against malware running with the user's OS privileges.

### 2. Closed Shadow DOM Is UI Isolation, Not a Security Boundary
- When inline preview UI is introduced in Milestone 5, it will use a **closed Shadow DOM** to prevent host-page stylesheets and casual DOM queries from breaking layout or styling.
- **Closed Shadow DOM is NOT a security boundary.** Malicious or compromised host-page JavaScript running in the same page context can monkey-patch DOM APIs (`attachShadow`, `Element.prototype`, etc.) or inspect text present in the page's own fields.
- Therefore, NextWrite never stores secrets (such as API keys) inside content scripts or Shadow DOM nodes, and never treats content-script UI state as trusted.

### 3. Message Validation (Sender, Payload, Size)
- All messages routed to the background service worker must pass strict validation defined in `extension/shared/messages.js`:
  - **Sender context:** `sender.id` must match `chrome.runtime.id`, and privileged actions (e.g., reading/writing settings) must originate strictly from extension pages—not content scripts.
  - **Payload shape:** Message `type` must be on an explicit allowlist, with validated field types and non-empty string checks.
  - **Request size:** Input character length and serialized UTF-8 byte length must stay within configured limits (`MAX_INPUT_CHARS`, `MAX_PAYLOAD_BYTES`).

### 4. XSS & Injection Defenses
- All dynamic content (including future AI responses) must be rendered using `textContent` or safe DOM APIs—never `innerHTML`.
- Extension pages rely on Manifest V3's strict default Content Security Policy (no inline scripts, no `eval`).
- No `web_accessible_resources` are declared, minimizing page-level extension fingerprinting.

### 5. Sensitive Form Fields
- Content scripts (Milestone 5) must skip `<input type="password">`, payment/card autocomplete fields (`cc-*`), and elements explicitly marked with `data-nextwrite-ignore`.
- Dedicated automated tests for sensitive-field detection will be added in Milestone 5.

## Planned Security-Focused Test Coverage
- Message sender, payload schema, and size-limit validation (`tests/unit/messages.test.js` — included in Milestone 1)
- Malformed, empty, truncated, and oversized AI responses (Milestone 3)
- Sensitive field exclusion and safe DOM text handling (Milestone 5)
