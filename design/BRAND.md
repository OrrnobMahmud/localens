# Localens brand guide

**See what Google sees.**

Localens is a local visibility audit for Google Business Profiles. The visual language is an
instrument: calm surfaces, one bright signal, clear measurements.

## Palette

| Token | Hex | Use |
|---|---|---|
| Ink | `#0B0F14` | structure, text, primary actions |
| Paper | `#F4F5F2` | page background, quiet surfaces |
| Lime | `#C8F169` | the single accent: primary action, selected state, export buttons |
| Lime deep | `#8FBF2A` | switch-on, subtle accents |
| White | `#FFFFFF` | cards |
| Line | `#E2E5DE` | borders and dividers |
| Muted | `#667085` | secondary text |
| Faint | `#98A2B3` | tertiary text, disabled |
| Red | `#C62828` | high-priority findings only |
| Amber | `#EF6C1A` | medium findings only |
| Gold | `#E0A800` | low findings only |
| Green | `#17733A` | pass, open, positive states only |

Lime is the only decorative accent. Status colours are functional and are never used for
decoration. No magenta, purple or blue gradients.

## Type

- **Geist** for everything; **Geist Mono** for labels, IDs and numerical tables.
- Display: 700 weight, tight tracking.
- UI text: 13–15px, 1.45–1.5 line height.
- Labels: 10–12px, uppercase, tracked.
- Numerals: tabular in tables.

## Shape

- Page and report cards: 7px radius.
- Panel: 12px radius.
- Buttons and chips: 6–7px.
- Keep the 4/6/8/12/16/18/24 spacing rhythm.
- Soft shadows only; no glassmorphism or heavy blur.

## Mark

The mark is a lens/magnifier on an ink rounded square, with a lime ring. The wordmark is lowercase
“localens”.

- `assets/logo.png` — ink wordmark for light surfaces
- `assets/logo-light.png` — paper wordmark for dark surfaces
- `assets/icons/*` — 16 / 32 / 48 / 128 app icons

## Voice

Precise, local, observant, quietly confident. Short sentences, concrete nouns, no hype.
British English.

## Export surface

The report export controls are part of the brand, not an afterthought:

- an ink pill with lime buttons;
- `PDF`, `HTML`, `CSV`;
- visible on screen, hidden in print;
- the exported HTML is self-contained: fonts and logos inlined, no scripts, no remote assets.

## Rules

**Do**

- Use ink for structure, paper for surfaces, lime for one clear signal.
- Keep status colours for status.
- Use Geist and the existing density.
- Keep exports self-contained and print-friendly.
- Design for 320px, 380px and 420px panel widths.

**Don’t**

- Don’t add a second accent colour.
- Don’t use lime for errors or warnings.
- Don’t introduce a second typeface.
- Don’t depend on remote fonts, images or CDNs.
- Don’t add a dark mode to this release.
