# Contributing to NextWrite

Thank you for your interest in contributing to **NextWrite** under **NextLabs**.

## Development Principles

- Keep the extension **zero-build** (plain HTML, CSS, and vanilla JavaScript).
- Keep permissions strictly minimal—any new Chrome permission requires clear written justification.
- Never hardcode API keys, secrets, or free-tier model IDs.
- Keep the UI dark-first, flat (no gradients), and free of unnecessary animations.
- Keep toolbar popup activation separate from keyboard shortcut and context-menu injection.
- Add or update documentation (`README.md`, `PRIVACY.md`, `SECURITY.md`, `CHANGELOG.md`) when behavior or data flows change.

## Local Setup

1. Clone the repository.
2. Open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.
3. Select the `extension/` folder.
4. After making edits, click the refresh icon on the NextWrite card in `chrome://extensions`.

## Code Conventions

- **Formatting:** See `.editorconfig` (2-space indent, UTF-8, LF line endings, trailing newline).
- **Modules:**
  - `extension/background/`, `extension/popup/`, `extension/options/`, and `extension/shared/` use native ES modules.
  - `extension/content/` (Milestone 5) will use classic IIFE scripts so no `web_accessible_resources` are required.
- **Validation:** Validate all runtime messages (sender context, payload schema, and size limits) via `extension/shared/messages.js`.
- **DOM Safety:** Use `textContent` and safe DOM creation helpers; avoid `innerHTML` with dynamic data.

## Testing Expectations

Tests use Node's built-in test runner (`node --test`) with zero external dependencies.

Run existing unit tests:

```bash
node --test tests/unit/messages.test.js
```

Planned test suites across milestones:
- **Milestone 1 (done):** Sender context validation, message schema validation, and character/UTF-8 byte limits.
- **Milestone 3:** Prompt construction, error mapping, and **malformed AI response** handling (empty choices, invalid JSON, missing content, oversized output).
- **Milestone 5:** **Sensitive field** exclusion (`password`, `cc-*`, `data-nextwrite-ignore`), input limits, and DOM replacement edge cases.

## Pull Requests

- Keep PRs small and focused on one milestone or issue.
- Verify no secrets, API keys, or local `.env` files are included in the diff.
- Do not claim a browser behavior works unless you have tested it manually in Chrome.
