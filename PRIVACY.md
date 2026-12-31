# Privacy Policy — NextWrite

- **Effective date:** 2026-12-31
- **Applies to:** NextWrite Chrome Extension (`v0.1.0`)
- **Repository:** https://github.com/sungjinwoo-monarch/NextWrite

NextWrite is an independently developed, open-source AI writing assistant for Google Chrome. It is designed with a minimal-data, user-controlled privacy model: there is no developer-operated backend server, no telemetry, and no background collection of your browsing or writing activity.

---

## 1. Information Stored Locally

NextWrite stores only the settings you explicitly enter in the Options page inside Chrome's device-local extension storage (`chrome.storage.local`):

- **OpenRouter API key** (`openrouterApiKey`) — used solely by the background service worker to authenticate requests you trigger.
- **Selected OpenRouter model ID** (`openrouterModelId`) — empty by default until you configure a model.
- **Default tone preset** (`defaultTone`) — one of `professional`, `casual`, `friendly`, `formal`, or `concise`.

NextWrite **deliberately does not use** `chrome.storage.sync`, so your API key and preferences are not synced across Google cloud sync servers. The extension does not store your prompts, improved outputs, or browsing history in local storage.

**Local storage security limitation:** `chrome.storage.local` is not encrypted against local malware or another person with access to your unlocked OS or browser profile. Saved API keys are never pre-filled back into the Settings DOM, never logged to the console, and never exposed to webpages or content scripts.

---

## 2. Information Transmitted & When Transmission Occurs

**NextWrite never transmits text automatically.** Network transmission occurs **only** when you explicitly trigger a writing action (clicking **Improve** in the popup, choosing an item in the **NextWrite** right-click context menu, or pressing `Ctrl+Shift+Y` / `Command+Shift+Y` on selected text).

When you trigger an action, the extension sends a single HTTPS `POST` request from the background service worker directly to:

`https://openrouter.ai/api/v1/chat/completions`

The request contains:

- **Authorization header:** Your configured OpenRouter API key (`Authorization: Bearer <your-key>`).
- **Content-Type header:** `application/json`.
- **X-Title header:** `NextWrite` (identifies the client name to OpenRouter; contains no user or page data).
- **Request body:** Your selected OpenRouter model ID, a system prompt for the chosen writing action/tone, and **only** the text you explicitly typed or selected (up to `6,000` characters / `32,768` UTF-8 bytes).

### Three-Hop Processing Path

1. **Your browser (NextWrite background service worker)** sends the text and instruction directly to OpenRouter over HTTPS.
2. **OpenRouter** authenticates your API key, applies your OpenRouter account settings and routing rules, and forwards the prompt to the **downstream model provider** hosting the model ID you chose.
3. **The downstream model provider** processes the prompt and returns the generated text back through OpenRouter to your browser.

---

## 3. Third-Party Data Retention & Limitations

- **OpenRouter and downstream providers are independent third parties.** Their data retention, prompt logging, abuse monitoring, model training opt-outs, and geographic processing are governed by **both** OpenRouter's privacy policy and the privacy policy/terms of the **downstream model provider** you select.
- **No developer control downstream:** NextWrite does **not** control, audit, or enforce zero-data-retention (ZDR) or training restrictions on OpenRouter or any downstream model provider.
- **Your choice of model:** Because NextWrite does not hardcode a free model, you decide which OpenRouter model and provider receive your text. Review your OpenRouter account privacy/routing settings and the chosen provider's terms before sending any text.
- **No NextWrite backend:** NextWrite operates no proxy, relay, database, or analytics server. Your text does not pass through any server operated by the developer.

---

## 4. What NextWrite Does Not Collect

- No developer-operated backend collection of any kind.
- No analytics, telemetry, crash reporting, advertising identifiers, or tracking pixels.
- No browsing history, active tab URLs, page titles, cookies, `HTTP-Referer` headers, or full-page DOM scraping.
- No automatic background monitoring or transmission of keystrokes or webpage text.
- No selling, renting, or sharing of user data with data brokers or advertisers.

---

## 5. Chrome Web Store Limited Use Compliance

The use of information received from Google Chrome APIs and user-submitted content adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/), including the **Limited Use** requirements:

- User text and configuration settings are used **solely** to provide and maintain the single disclosed writing-assistance feature initiated by the user.
- Data is **not** transferred to third parties except to OpenRouter (and your selected downstream model provider) directly to fulfill your explicit writing-assistance request.
- Data is **not** used for personalized or generalized advertising, creditworthiness, lending, or unrelated profiling.
- Because the developer operates no backend server, humans associated with NextWrite do not read or access your writing or API key.

---

## 6. Sensitive & Ignored Form Fields

When invoked inline on a webpage, NextWrite's DOM adapter attempts to exclude:

- `<input type="password">`
- Fields whose `autocomplete` attribute contains `cc-*`, `current-password`, `new-password`, `one-time-code`, or `webauthn`
- `<input>` or `<textarea>` elements whose `name` or `id` matches common credential/payment tokens (`password`, `passwd`, `pwd`, `cvv`, `cvc`, `csc`, `ccnum`, `ccnumber`, `cardnumber`, `card-number`, `card_number`, `creditcard`, `credit-card`, `credit_card`, `iban`, `routing`, `ssn`, `otp`, `pin`, and camelCase variants `cardNumber`, `creditCard`, `routingNumber`, `ccNumber`)
- Non-prose input types (`email`, `tel`, `number`, `hidden`, `checkbox`, `file`, etc.)
- Elements or ancestor containers marked with `data-nextwrite-ignore` (unless set to `"false"`)

**Limitation & user responsibility:** Heuristic detection cannot identify every custom-named sensitive field, and a read-only selection spanning outside an ignored element may not detect an ignored descendant. Do **not** submit passwords, payment details, API keys, regulated personal data, health/financial records, or confidential corporate information unless you have verified that your OpenRouter account settings and chosen downstream provider permit it.

NextWrite never replaces webpage text automatically; you must explicitly review the preview and click **Accept**.

---

## 7. Chrome Permissions & Purpose

| Permission | Purpose |
| --- | --- |
| `storage` | Persist your OpenRouter API key, model ID, and default tone locally via `chrome.storage.local`. |
| `activeTab` | Grant temporary access to the active tab **only** when you invoke NextWrite via context menu or keyboard shortcut. |
| `scripting` | Inject the DOM adapter, preview overlay, and content coordinator on demand (no permanent content script on all sites). |
| `contextMenus` | Add the **NextWrite** selection right-click menu (`Fix Grammar`, `Rewrite`, `Adjust Tone`, `Shorten`, `Expand`). |
| `https://openrouter.ai/*` (`host_permissions`) | Allow the background service worker to send HTTPS `POST` requests to `https://openrouter.ai/api/v1/chat/completions`. |

NextWrite does **not** request `<all_urls>`, `tabs`, `history`, `cookies`, or `web_accessible_resources`.

---

## 8. Contact & Security Reporting

- **General questions or privacy inquiries:** Open an issue at https://github.com/sungjinwoo-monarch/NextWrite/issues (do not include API keys, personal data, or private text).
- **Security vulnerabilities:** Follow the private reporting guidance in [SECURITY.md](SECURITY.md).

---

## 9. Changes to This Policy

Updates to this privacy policy will be published in this repository and summarized in [CHANGELOG.md](CHANGELOG.md).
