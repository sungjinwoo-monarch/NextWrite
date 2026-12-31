# Chrome Web Store Submission Guide — NextWrite `v0.1.1`

Preparation sheet for submitting **NextWrite `v0.1.1`** to the Chrome Web Store Developer Dashboard.
Every declaration below reflects the verified implementation in `extension/` as of `v0.1.1`.

> **Important:** Google reviews each submission independently. This document prepares accurate disclosures—it does **not** guarantee Chrome Web Store approval.

---

## 1. Store Listing Copy

### Extension Name
`NextWrite`

### Short Description *(≤ 132 characters — matches `extension/manifest.json`)*
`Privacy-first, open-source AI writing assistant powered by your own OpenRouter API key.` *(87 characters)*

### Single-Purpose Description *(for the Developer Dashboard)*
NextWrite improves user-selected or user-entered text on demand using five writing actions (fix grammar, rewrite, adjust tone, shorten, and expand) via the user's own OpenRouter API key and chosen model ID.

### Full Store Description
```text
NextWrite is a lightweight, open-source AI writing assistant for Chrome. Fix grammar, rewrite sentences, adjust tone, shorten, and expand text without leaving the page.

Bring your own OpenRouter API key and choose any OpenRouter model ID you trust. There is no developer-operated backend, no telemetry, and no always-on background scraping.

FEATURES
• Fix Grammar — Correct grammar, spelling, punctuation, and phrasing while preserving meaning.
• Rewrite — Improve clarity, flow, and readability.
• Adjust Tone — Switch between Professional, Casual, Friendly, Formal, and Concise presets.
• Shorten — Tighten wording while keeping core facts intact.
• Expand — Develop ideas already present in your text without inventing facts.
• Toolbar Popup — Standalone editor (up to 6,000 characters) with Copy, Replace, and Cancel controls.
• Inline Assistant — Select text on a webpage and invoke via right-click menu or Ctrl+Shift+Y (Command+Shift+Y on macOS).
• Explicit Review — Original and improved text appear in a preview panel. Webpage text is never replaced until you click Accept.

PRIVACY & SECURITY
• Local API key storage — Saved in chrome.storage.local (never synced to cloud storage or exposed to webpages).
• Background-only API calls — Only the service worker contacts https://openrouter.ai/api/v1/chat/completions; active tab URLs, page titles, and HTTP-Referer headers are never sent.
• On-demand permissions — Uses activeTab and scripting instead of <all_urls>.
• Sensitive-field exclusions — Skips password, payment/card, OTP, non-prose inputs, and data-nextwrite-ignore containers (heuristic protection; never submit confidential data without checking provider policies).
• Open source (MIT) — Inspect the source code at https://github.com/sungjinwoo-monarch/NextWrite

IMPORTANT
You must provide your own OpenRouter API key and model ID. Submitted text is sent directly from your browser to OpenRouter and forwarded to your selected downstream model provider. Data retention and training policies are governed by OpenRouter and that downstream provider—NextWrite does not control them.

Scope note: NextWrite focuses on on-demand writing improvements. It does not include always-on background proofreading, plagiarism detection, or team style guides.
```

### Category Recommendation
- **Primary category:** `Productivity` → `Tools` *(or `Workflow & Planning`, depending on current Chrome Web Store category picker)*
- **Language:** `English`

---

## 2. Permission Justifications

Copy-paste ready explanations for every permission in `extension/manifest.json`:

| Manifest Entry | Value | Justification |
| --- | --- | --- |
| `permissions` | `storage` | Stores the user's OpenRouter API key, custom model ID, and default tone preset locally via `chrome.storage.local`. Never uses `chrome.storage.sync`. |
| `permissions` | `activeTab` | Grants temporary access to the currently active `http(s)` tab only when the user explicitly clicks a NextWrite context-menu item or presses `Ctrl+Shift+Y` / `Command+Shift+Y`, allowing NextWrite to capture the selected text and display the inline preview. |
| `permissions` | `scripting` | Injects the three local classic IIFE scripts (`content/dom-adapter.js`, `content/overlay.js`, `content/content.js`) on demand when invoked by the user, avoiding persistent content scripts across all websites. |
| `permissions` | `contextMenus` | Registers the **NextWrite** selection right-click menu with **Fix Grammar**, **Rewrite**, **Adjust Tone** (5 presets), **Shorten**, and **Expand** entries. |
| `host_permissions` | `https://openrouter.ai/*` | Permits the background service worker to send HTTPS `POST` requests to `https://openrouter.ai/api/v1/chat/completions` when the user triggers a writing action. No other external hosts are contacted. |

**Permissions intentionally omitted:** `<all_urls>`, `tabs`, `history`, `cookies`, `clipboardRead`, `notifications`, `web_accessible_resources`.

---

## 3. Remote Code Declaration

- **Does this extension execute remotely hosted code?** **No.**
- All JavaScript, HTML, CSS, and icon assets are bundled inside `extension/`.
- Verified zero usage of `eval()`, `new Function()`, `importScripts()`, remote `<script>` tags, or external CDN stylesheets/fonts.
- Text responses returned by OpenRouter are strictly rendered as plain text via `textContent`, `textarea.value`, or `document.createTextNode()`.

---

## 4. Data Collection, Transmission & Category Guidance

> **Do not blindly check boxes.** Verify each option against the current wording in the Chrome Web Store **Privacy practices** tab before submitting.

### Key Implementation Facts
- **Developer data collection:** **None.** There is no developer-operated server, analytics, crash reporting, or telemetry.
- **Direct user-initiated transmission to a third party:** **Yes.** When the user explicitly clicks **Improve** (popup), selects a context-menu action, or presses `Ctrl+Shift+Y`, the extension sends:
  - User-entered or user-selected text (up to `6,000` chars)
  - The user's OpenRouter API key (in `Authorization: Bearer`)
  - The selected OpenRouter model ID and system instruction
  - Header `X-Title: NextWrite`
- **Destination:** `https://openrouter.ai/api/v1/chat/completions` (forwarded by OpenRouter to the user's chosen downstream model provider).
- **Not transmitted / not collected:** Browsing history, active tab URLs, page titles, `HTTP-Referer`, cookies, IP tracking by developer, keystrokes outside explicit invocations, location, financial/payment records (explicitly excluded by heuristics, though users control what they paste into the popup), or health data.

### Data Categories to Evaluate in the Developer Dashboard

| CWS Data Category | Likely Applicable? | Reasoning Based on Implementation |
| --- | --- | --- |
| **Website content** *(e.g., text on a webpage)* | **Likely Yes** *(review dashboard definition)* | When the inline assistant is invoked on a webpage, selected text from that webpage is sent to OpenRouter and the downstream model provider at the user's request. Popup-entered text is also user-provided text. |
| **Authentication information** *(API key)* | **Likely Yes / Review carefully** | The user's OpenRouter API key is stored locally in `chrome.storage.local` and sent as a `Bearer` token to `openrouter.ai` (the issuing service itself). Review whether Google's current tooltip considers a BYO API key sent only back to its issuer as "collected/handled authentication info." |
| **Personally identifiable information** | **Possibly — User-controlled** | NextWrite does not ask for or extract PII, **but** users may voluntarily select or paste text containing names, emails, or other PII and transmit it to OpenRouter. Check Google's current guidance on user-supplied free-form text. |
| Health information | No | Not requested or targeted. |
| Financial and payment information | No | Payment/card inputs are excluded heuristically; not collected or processed as payment data. |
| Personal communications | **Possibly — User-controlled** | NextWrite does not scan emails/chats, **but** users may manually select text inside an email draft or chat input to rewrite it. |
| Location | No | Not accessed or transmitted. |
| Web history | No | `history` permission is not requested; URLs are never read or transmitted. |
| User activity | No | No keylogging, clickstream, or analytics. |

### Certifications (Expected on Privacy Practices Tab)
Based on the current implementation, the developer can certify **if accurate to their own operation**:
- Data is **not** sold to third parties (outside approved use cases).
- Data is **not** used or transferred for purposes unrelated to the item's core functionality.
- Data is **not** used or transferred to determine creditworthiness or for lending purposes.

---

## 5. Privacy Policy URL

- **Proposed public HTTPS URL:**
  `https://github.com/sungjinwoo-monarch/NextWrite/blob/main/PRIVACY.md`
- **Alternative (if preferred):** Enable GitHub Pages serving a standalone HTML privacy policy page.
- Verify the URL loads publicly while **logged out** before pasting it into the Developer Dashboard.

---

## 6. Chrome Web Store Limited Use Compliance Checklist

- [x] Single, clear writing-assistance purpose documented.
- [x] No analytics, telemetry, ads, affiliate injection, or tracking pixels in `extension/`.
- [x] Zero developer-operated backend servers; user text goes only to OpenRouter on explicit user trigger.
- [x] Minimal permissions (`storage`, `activeTab`, `scripting`, `contextMenus`, `https://openrouter.ai/*`) — no `<all_urls>`.
- [x] No remote executable code.
- [x] `chrome.storage.local` only (never `chrome.storage.sync`).
- [x] Sensitive-field heuristic exclusions and explicit **Accept** gate before replacing webpage text.
- [x] Accurate `PRIVACY.md` acknowledging OpenRouter and downstream model provider policies.
- [ ] **Developer decision / UX check:** Add a concise inline disclosure inside the **popup** (and mention downstream model providers in **Settings**) so users see third-party processing before their first request (see audit report recommendation).
- [ ] **Developer check:** Confirm `PRIVACY.md` and `SECURITY.md` updates are committed & pushed so the public GitHub privacy policy URL reflects the latest text before submission.

---

## 7. Unresolved Questions Requiring Developer Decision

1. **Popup & Settings third-party disclosure:** Should we add a compact one-line notice in `popup.html` (e.g., *"Text is sent to OpenRouter & your chosen model provider."*) and update one sentence in `options.html` Step 3 to mention downstream model providers?
2. **Public support / contact email:** Chrome Web Store requires a developer contact email in the Developer Dashboard (separate from the repository). Decide which email address to publish.
3. **GitHub Security Advisories:** Verify that **Private vulnerability reporting** is enabled on `https://github.com/sungjinwoo-monarch/NextWrite/security`.
4. **Tighter `host_permissions` (optional):** `https://openrouter.ai/api/*` is slightly narrower than `https://openrouter.ai/*`. Keep `https://openrouter.ai/*` for `v0.1.1` unless you also update the manifest test and want a narrower pattern.
5. **Promotional assets for the Store Listing:** Chrome Web Store requires:
   - Store icon: `128×128` PNG (available at `extension/assets/icons/icon-128.png`).
   - Screenshots: **1–5** images at `1280×800` or `640×400` PNG/JPEG (24-bit, no alpha). Note: the existing `docs/screenshots/*.png` files are `808×920`, `808×716`, `1520×1720`, and `1920×1280` — they must be **composed or resized onto `1280×800` frames** before uploading to the Chrome Web Store.
   - Small promo tile (required if featured / recommended): `440×280` PNG/JPEG.
6. **Reviewer testing note:** Because NextWrite requires a user-supplied OpenRouter API key (BYOK), consider providing a brief note in the Developer Dashboard's **Instructions for reviewers** explaining that reviewers need an OpenRouter key and model ID (or supplying a temporary scoped, low-credit test key if you choose — never commit any key to Git).
7. **Package scope:** Zip **only the contents of `extension/`** (so `manifest.json` sits at the root of the ZIP), excluding `tests/`, `docs/`, `.git/`, and markdown files.
