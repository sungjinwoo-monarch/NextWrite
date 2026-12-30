# Screenshot Assets

Genuine screenshots of NextWrite used in the root [README.md](../../README.md).

All images use sample placeholder text only — never capture a real OpenRouter API key, unmasked secret input, or private webpage content.

## Current Screenshots

| Filename | Demonstrates | Dimensions (2× PNG) | Recommended Capture Size |
| --- | --- | --- | --- |
| `popup.png` | Toolbar popup editor showing Draft input, `Tone` action dock, `Professional` selector, numbered `2 Improved` diff panel with **Copy** / **Replace**, and balanced **Improve** bottom dock | `808×920` | `404×460` CSS px at `2×` scale |
| `popup-loading.png` | Toolbar popup showing the amber missing-API-key configuration notice, live loading banner, disabled **Improve** button, and active **Cancel** button | `808×716` | `404×358` CSS px at `2×` scale |
| `settings.png` | Settings window with pill section navigation (`API Key`, `Model`, `Privacy`), masked API key controls, custom model ID, interactive default tone presets, unencrypted storage notice, and **Save Settings** dock | `1520×1720` | `760×860` CSS px at `2×` scale |
| `inline-preview.png` | Closed Shadow DOM inline writing assistant floating over `tests/fixtures/qa-page.html`, comparing `1 Original` vs. `2 Improved` text with **Accept**, **Copy**, **Retry**, and **Discard** controls | `1920×1280` | `960×640` CSS px at `2×` scale |

> The current images were captured at `2×` device scale factor in headless Chrome directly from the extension's HTML, CSS, assets, and `extension/content/overlay.js` using synthetic sample data.

## Refreshing Screenshots After UI Changes

1. Open the updated extension in Chrome (load `extension/` unpacked at `chrome://extensions`), or render the actual extension files against `tests/fixtures/qa-page.html` at `2×` device scale factor.
2. Wait for transitions and animations to finish so sliding indicators and panels render in their settled state (for example, pass `--virtual-time-budget=3000` if capturing with headless Chrome).
3. Capture with fake sample text only and keep the API key field empty and masked.
4. Overwrite the matching file in `docs/screenshots/` using the exact filenames above:
   - `popup.png`
   - `popup-loading.png`
   - `settings.png`
   - `inline-preview.png`
5. Verify every image link in the root [README.md](../../README.md) resolves cleanly and review the rendered preview before committing.
