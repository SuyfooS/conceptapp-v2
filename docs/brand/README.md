# ConceptApp's logo and icon

Orel chose this design on 8 November 2026. ChatGPT made it; the files here are
it redrawn as vectors. The mark is rebuilt from its shapes, the wordmark traced
from its letters, so every size stays sharp. On 27 December 2026 he changed its colour
from purple to ink blue; the shapes stayed.

## Files

| File | What it is for |
|---|---|
| `logo.svg`, `logo.png` | The mark and the name, on light backgrounds. Transparent. |
| `logo-on-dark.svg`, `logo-on-dark.png` | The same with a white name, on dark backgrounds. |
| `mark.svg` | The mark alone. |
| `app-icon.svg` | The app icon: the mark in white on ink blue, square and full bleed. The stores and phones round the corners themselves. |
| `app-icon-1024.png` | The App Store icon: 1024×1024, opaque RGB with no alpha channel (App Store Connect refuses one). |
| `app-icon-512.png` | The Google Play icon: exactly 512×512. |
| `app-icon-light.svg`, `app-icon-light-1024.png` | A light variant: the ink blue mark on white. Not used yet. |

What the app serves is made from the same shapes:

- `app/icon.svg`: the browser tab, rounded and with the mark a little larger.
- `public/icon-192.png`, `public/icon-512.png`, `public/apple-touch-icon.png`: the home screen.
- `public/icon-maskable-512.png`: Android, with the mark inside its safe zone.
- `packages/ui/logo-paths.ts`: the `Logo` and `LogoMark` components (`@ui/logo`).

## Colours

| | In the files | In the app (`@ui/logo`) |
|---|---|---|
| The C | `#16325C`, or `#8FB4EA` in the `on-dark` files | `brand`: `#16325C` in light, `#8FB4EA` in dark |
| The card behind it | `#6F809A`, or `#61799B` in the `on-dark` files | `brand-2`: 62% of the brand over the surface, in sRGB |
| The name | `#141318`, or white in the `on-dark` files | `ink`, the text colour |
| The icon's cards | `#98A4B7` and `#D0D6DE` behind a white C | |

Icons are opaque PNGs (no alpha channel); only the logo PNGs are transparent.

## Rules

- The logo is ConceptApp's own, in ConceptApp's colour: sign-in, the console,
  marketing and the stores. Never inside a business's screens, which carry the
  business's colour.
- Keep clear space around it of at least the height of the C's opening.
- Don't recolour, stretch, outline or add shadows. On a photo or a coloured
  background, use the white-name version on a dark area, or the icon.
