# Localens

**See what Google sees.**

Localens is a local visibility audit for Google Business Profiles. The product lives at
[orrnobmahmudseo.com](https://orrnobmahmudseo.com/).

This repository publishes the **public-facing parts** of Localens:

- the Localens wordmark, reversed wordmark, app icon and Geist font bundle;
- the brand tokens (`src/localens-brand.js`);
- the report export helper (`src/export.js`) used for PDF, self-contained HTML and CSV;
- the self-hosted field-position feed (`site/localens-config.json`);
- the brand guide (`design/BRAND.md`) and the feed upload notes (`site/README.md`).

## What is not here

The extension itself is a private fork of a third-party commercial extension. Its source,
manifest, UI markup and screenshots are **not** published in this repository for licensing
reasons. Nothing in this repository contains third-party extension code.

This is not a build of the extension and cannot be loaded as one. It is the public brand, site
and export-helper surface.

## Brand

- Name: Localens
- Tagline: See what Google sees.
- Ink `#0B0F14` · Paper `#F4F5F2` · Lime `#C8F169` · Geist
- The mark is a lens/magnifier on an ink rounded square.
- See [`design/BRAND.md`](design/BRAND.md) for the full guide.

## The self-hosted feed

`site/localens-config.json` is uploaded to:

`https://orrnobmahmudseo.com/localens-config.json`

It is a data-only JSON file that tells the Localens parser where Google Maps places fields. An
empty `fields` object means “use the built-in positions”. It sends no user or business data.
See [`site/README.md`](site/README.md) for the schema and upload steps.

## Export helper

`src/export.js` builds the report's PDF, self-contained HTML and CSV exports. It is plain browser
JavaScript, no dependencies, no build step. `src/localens-brand.js` carries the Localens tokens and
the embedded Geist font used by the report.

## Licence

Original Localens brand assets and code: © Orrnob Mahmud. All rights reserved unless stated
otherwise. The Geist fonts are licensed under the SIL Open Font License 1.1; see
[`LICENSES/Geist-OFL-1.1.txt`](LICENSES/Geist-OFL-1.1.txt).

See [`NOTICE.md`](NOTICE.md) for scope and third-party notices.
