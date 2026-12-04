# Localens

**See what Google sees.**

A clean-room Google Business Profile audit extension. It reads the listing you already have open
on Google Maps, scores what is missing, and produces a branded report with PDF, HTML and CSV
export.

No paid API. No scraping service. No backend. No third-party extension code.

## What it does

- Detects a Google Maps place page and a search results page.
- Reads the visible listing fields: name, category, address, website, phone, opening hours,
  rating, review count, photos, booking link, UTM tracking, plus code, place ID, CID and
  service-area status.
- Reads the review summary: 5★–1★ breakdown, review topics and review quotes.
- Reads the latest owner post, photo/video categories and popular times when visible.
- **Scan details** reads the About tab on demand for the description, service options, offerings,
  payments and other attributes.
- On a search page: overview metrics, top results, categories used, service-area count, average
  distance and a search CSV.
- On a listing opened from a search: competitor comparison for rating, reviews, position, reviews
  needed to reach the average, and the categories competitors use.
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
```

## Test

```powershell
npm test
```

## Scope and limits

This is the visible-data edition. It does not use Google's internal data or a paid Places API.

- Search comparison needs a search in the same tab session. A place opened directly has no
  search context, so the competitor section is omitted.
- The full services list, total photo count, structured popular-times chart, average weekly
  hours, average photo count and some internal IDs are not exposed in the DOM. Localens shows
  what is visible: About sections, photo categories, popular-times text and the public IDs.
- Review-request tracking (the OG's reminder workflow) is not implemented yet.
- Google Maps changes its markup; selectors live in `src/content.js` and are the first thing to
  check when a field stops appearing.
- No remote configuration and no network calls other than the Maps page itself.

The next steps are fixture tests for the DOM reader, a Photo viewer scan for the total photo
count, a review-request reminder, and an optional official Places API adapter for a public
release.

## Privacy

Everything runs locally. The extension stores only the auto-open setting. Reports are generated
locally; exported files are downloads. There is no account, analytics or telemetry.

## Licence

Localens code and brand assets: © Orrnob Mahmud. The Geist fonts are licensed under the SIL Open
Font License 1.1; the licence text is included in the public assets repo.
