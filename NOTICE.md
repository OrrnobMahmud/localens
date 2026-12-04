# Scope and notices

## What this repository is

The clean-room Localens Chrome extension: the manifest, page bridge, parser, content script,
audit rules, report, export layer, brand assets and tests.

It is installable with **Load unpacked** from this folder.

## Clean-room statement

All extension code in this repository is original Localens code. It contains no third-party
extension code. The proprietary build used only as a behavioural reference is not included.

## Data source

When Google Maps loads, Google sends the full business data to the browser. Localens includes a
page-world bridge (`src/page-bridge.js`) that copies responses Google Maps has already fetched and
parses them locally (`src/parser.js`).

- No extra request to Google, no API key, no cloud service and no backend.
- The payload is undocumented and can change when Maps changes.
- Reading the Maps page payload may conflict with Google Maps' terms for a public release. This
  build exists because the project owner asked for OG-level data; use it with that risk in mind.

## Not affiliated

Localens is not affiliated with, endorsed by or sponsored by Google.

## Third-party components

- **Geist** and **Geist Mono** fonts, © 2023 Vercel, in collaboration with basement.studio.
  Licensed under the SIL Open Font License, Version 1.1. The licence text is in
  `LICENSES/Geist-OFL-1.1.txt`.

## Warranty

Everything here is provided as-is, without warranty of any kind.

## Contact

[orrnobmahmudseo.com](https://orrnobmahmudseo.com/)
