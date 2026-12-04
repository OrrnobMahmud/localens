# Localens

**See what Google sees.**

A clean-room Google Business Profile audit extension. It reads the listing you already have open
on Google Maps, scores what is missing, and produces a branded report with PDF, HTML and CSV
export.

No paid API. No scraping service. No backend. No third-party extension code.

This repository is the clean-room implementation. It contains no third-party extension code.
The proprietary build used only as a behavioural reference is not included.

## What it does

- Detects a Google Maps place page.
- Reads the visible listing fields: name, category, address, website, phone, opening hours,
  rating, review count and whether photos are present.
- Scores the profile and lists concrete improvements.
- Shows the audit in a Localens panel on Maps.
- Opens a standalone report tab with the export bar.
- Exports PDF (Chrome print), one self-contained HTML file, and CSV.

## Install

1. Open `chrome://extensions` and enable Developer mode.
2. Choose **Load unpacked** and select this folder.
3. Open a Google Maps business listing.

The panel opens automatically. Minimise it to the Localens chip and reopen from the chip. The
popup has an auto-open switch.

## Structure

```
manifest.json              Manifest V3
src/audit.js               audit rules, score, report HTML, CSV
src/content.js             Maps panel, DOM reader, actions
src/background.js          report-tab handoff
src/report.html            report shell
src/report.js              report renderer
src/export.js              report export bar (PDF / HTML / CSV)
src/localens-brand.js      brand tokens and embedded Geist font
src/popup.html / popup.js  toolbar popup
assets/                    wordmark and icons
tests/                     Node tests for the audit and report
design/BRAND.md            brand guide
LICENSES/Geist-OFL-1.1.txt Geist font licence
```

## Test

```powershell
npm test
```

## Scope and limits

This is a working MVP, intentionally narrow:

- It reads only what is visible on the listing page. It does not use Google's internal data or a
  paid Places API.
- It does not yet compare against competitors, read review topics, services or posts.
- Google Maps changes its markup; selectors live in `src/content.js` and are the first thing to
  check when a field stops appearing.
- No remote configuration and no network calls other than the Maps page itself.

The next steps are fixture tests for the DOM reader, more visible fields (description, photos
count, attributes), and an optional official Places API adapter for a public release.

## Privacy

Everything runs locally. The extension stores only the auto-open setting. Reports are generated
locally; exported files are downloads. There is no account, analytics or telemetry.

## Licence

Localens code and brand assets: © Orrnob Mahmud. The Geist fonts are licensed under the SIL Open
Font License 1.1; the licence text is in `LICENSES/Geist-OFL-1.1.txt`.
