# Localens

**See what Google sees.**

A clean-room Google Business Profile audit extension. It reads the listing you already have open
on Google Maps — the rendered page and the data Maps already sent to the browser — scores what is
missing, and produces a branded report with PDF, HTML and CSV export.

No paid API. No scraping service. No backend. No third-party extension code.

## What it does

- Detects a Google Maps place page and a search results page.
- Reads the visible listing fields: name, category, address, website, phone, opening hours,
  rating, review count, photos, booking link, UTM tracking, plus code, place ID, CID and
  service-area status.
- Reads the Maps data payload as well: the full services list, total photo count, review
  distribution/topics, owner posts, description, detailed hours, attributes and internal IDs.
- Reads review quotes and the latest owner post.
- **Scan details** can still read the About tab if a payload field is missing.
- On a search page: overview metrics, top results, categories used, service-area count, average
  photos/distance and a search CSV.
- On a listing opened from a search: competitor comparison for rating, reviews, photos, distance,
  weekly hours, position, reviews needed to reach the average, and the categories competitors use.
- Weekly hours total, rating-step table (5★ reviews needed per 0.1), ad-rank and
  storefront/service-area badges.
- Payload breadth: Google summary, price range, timezone, status, highlights, location areas,
  additional and holiday hours, recent-post status, profile ID, coordinates, edit link and
  booking links.
- Photo gallery with video playback, popular-times chart when Google provides data.
- 16-item checklist and Dismissible feedback prompt after three listings.
- In-panel Auto toggle, popup master switch and "Show panel on this tab".
- Scores the profile and lists concrete improvements.
- Shows the audit in a Localens panel on Maps.
- Opens a standalone report tab with the export bar.
- Exports PDF (Chrome print), one self-contained HTML file, and CSV.
- On Google Search: a dismissible Localens hint when a local business panel appears; it opens the
  same query in Google Maps and can be disabled in the popup.

## Data source

When Maps loads, Google sends the full business data to the browser. Localens includes a
**page-world bridge** (`src/page-bridge.js`) that copies the responses Google Maps already fetched
and parses them locally (`src/parser.js`).

- No extra request to Google, no API key, no cloud service.
- The payload is undocumented and can change when Maps changes; field paths live in
  `src/parser.js`.
- For a public release this may conflict with Google Maps' terms; keep that risk in mind.

## Install

1. Open `chrome://extensions` and enable Developer mode.
2. Choose **Load unpacked** and select this folder.
3. Open a Google Maps business listing.

The panel opens automatically. Minimise it to the Localens chip and reopen from the chip. The
popup has an auto-open switch.

### Firefox

A Firefox build is included (`manifest.firefox.json`; it uses an event-page background because
Firefox does not support MV3 background service workers) and needs **Firefox 142+**.

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on** and select `manifest.json` from the Firefox build folder.
3. For a permanent install, submit the Firefox ZIP to addons.mozilla.org for signing
   (release Firefox only runs signed add-ons).

## Structure

```
manifest.json              Manifest V3 (Chrome/Edge)
manifest.firefox.json      Manifest V3 for Firefox (event-page background)
src/page-bridge.js         main-world hook for the Maps data payload
src/parser.js              clean-room payload parser
src/fields.js              additional payload field extractors
src/audit.js               audit rules, score, report HTML, CSV
src/competitors.js         competitor comparison helpers
src/parity.js              parity calculations (hours, rating steps, open-now)
src/content.js             Maps panel, merge, actions
src/background.js          report-tab handoff (service worker / event page)
src/remote-config.js       optional cached remote field-config
src/search-hint.js         Google Search hint card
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

- The Maps payload is undocumented. Google changes it without notice; field paths live in
  `src/parser.js` and are the first thing to check when a hidden field disappears.
- Search comparison needs a search in the same tab session. A place opened directly has no
  search results to compare against; run a search first.
- The feedback prompt is not a Chrome Web Store review prompt; the extension is not published yet.
- Popular times and weekly hours depend on what Google puts in the payload; the chart renders when
  the data is present, and the comparison shows “—” when it is not.
- Some listings (museums, hotels) return a cut-down Maps payload without reviews, services or
  photos. The reference extension shows the same missing sections, so Localens keeps parity and
  shows what the payload actually contains.
- For a public release, reading the page payload may conflict with Google Maps' terms. This build
  exists because you asked for that data; keep that risk in mind.
- No paid API, no backend, no scraping service: the bridge only copies responses the Maps page
  already fetched. An optional field-config can be fetched from the project domain and cached; it
  carries no listing data.

## Privacy

Everything runs locally. The bridge reads responses already delivered to the browser and passes
them to the extension's own parser; nothing is uploaded. The extension stores only the auto-open,
search-hint and feedback settings. Reports are generated locally; exported files are downloads.
There is no account, analytics or telemetry.

## Licence

Localens code and brand assets: © Orrnob Mahmud. The Geist fonts are licensed under the SIL Open
Font License 1.1; the licence text is in `LICENSES/Geist-OFL-1.1.txt`.
