# Security — Vayu

Threat model: a static client-side site with no backend, no accounts and
no stored user data. The rules below follow from that, and each one is
checked by `tests/security.test.js` (run with `npm test`).

## What does not exist

- No backend, no server-side code, no database.
- No cookies, no `localStorage`, no analytics, no tracking pixels.
- No user accounts, no passwords stored anywhere.
- No `eval()`, no `document.cookie`, no `innerHTML` built from
  unescaped user or model text (see below).

## The API key (the only secret in the system)

- The Gemini API key is **optional**. Without it the app is fully
  usable: the rule-engine fallback summary is shown instead.
- It is entered in a `type="password"` input and kept in
  `sessionStorage` only — it never touches `localStorage`, is never
  written to disk, and is cleared when the tab closes or the user taps
  "Clear".
- It is sent only to `generativelanguage.googleapis.com` over HTTPS,
  as an encoded `?key=` query parameter on a single `generateContent`
  call (the API-key auth the Generative Language API documents).
- No key is committed to the repo. `tests/security.test.js` fails the
  build if a key-shaped literal (`AIza…` followed by key characters)
  appears in any source file. (The placeholder text `AIza…` in the
  input's placeholder is not a key.)

## Network

- Every fetch in the codebase goes to exactly two hosts, both HTTPS:
  `air-quality-api.open-meteo.com` and
  `generativelanguage.googleapis.com`. `tests/security.test.js` asserts
  that no `http://` URL appears in any JavaScript file.
- The only other third-party host is Google Fonts (font files only),
  loaded with system-font fallbacks.
- Both API calls happen only on an explicit user action (refresh /
  detect location / generate summary). There is no background fetching.

## Injection

- Every string interpolated into `innerHTML` passes through
  `escapeHtml` (`app.js`). City names, band names and prompt slots are
  escaped at the point of rendering.
- The Gemini model's reply is inserted with `textContent`, never as
  HTML, so model output cannot inject markup.
- The Gemini prompt is built only from rule-engine numbers and the
  user's own form selections; the model is instructed to use those
  numbers and no others (`gemini.js`, `buildGeminiPrompt`).

## Honest limits

- There is no server, so there is no server-side rate limiting or
  allow-listing. Abuse resistance comes from the design instead: API
  calls happen only on explicit taps, and the Gemini call carries an
  `AbortController` so a stale request cannot overwrite a newer one.
- The page cannot verify that a user-supplied API key belongs to them;
  it is their own key, entered by them, used only from their browser.
