# Accessibility — Vayu

What the page does for accessibility, and where each claim is verified.
Run `npm test` — `tests/html-a11y.test.js` checks the static claims below
against `index.html` and `styles.css` on every run.

## Document structure

- `<html lang="en">`, a descriptive `<title>`, and a viewport meta tag.
- Exactly one `<h1>`; headings follow a logical order (`h1` → `h2` → `h3`,
  no skipped levels). Verified in `tests/html-a11y.test.js`.

## Keyboard and focus

- Every interactive control is a native `<button>`, `<input>` or `<select>`,
  so it is keyboard-operable and focusable with no extra code.
- `styles.css` defines a visible `:focus-visible` outline for
  `select`, `input`, `button` and `a`.

## Names and roles

- Every `<input>` has an accessible name: a visible `<label>` (commute,
  fuel, home, purifier selects) or a screen-reader-only `<label>`
  (city search, Gemini API key input), or an `aria-label` (AQI slider,
  AQI number input, "Detect my location" button).
- Every `<button>` has visible text or an `aria-label`.
- Household member pills are toggle buttons with `aria-pressed`.
- The city search is a combobox (`role="combobox"`, `aria-expanded`,
  `aria-controls="citySuggest"`, `aria-autocomplete="list"`).
- Verified in `tests/html-a11y.test.js`.

## Colour is never the only signal

- The AQI band is shown as a number, a band name, the CPCB band name and
  guidance text — the band colour is an accent, not the message.
- Body text is dark ink on light backgrounds; the four band colours are
  the exact Google brand colours (Blue #4285F4, Red #EA4335,
  Yellow #FBBC05, Green #34A853).

## Motion

- `styles.css` disables animations under
  `@media (prefers-reduced-motion: reduce)`.

## Images

- The page contains zero `<img>` elements, so there is no missing-alt
  risk. The only artwork is the favicon (an inline SVG data URI).

## Known limits (stated honestly)

- Contrast ratios have not been measured with an automated audit tool;
  no WCAG conformance level is claimed. The checks above are structural
  (names, roles, order, focus, motion), not a full audit.
- The app is English-only; there is no translation UI yet.
