# Efficiency — Vayu

Measured facts about size, network use and work done per interaction.

## Payload

Static source, no build step, no framework, no images:

| File | Size |
|---|---|
| `index.html` | ~21 KB |
| `styles.css` | ~27 KB |
| `rule-engine.js` | ~49 KB (includes the 42-city database) |
| `app.js` | ~26 KB |
| `gemini.js` | ~10 KB |
| `README.md` | ~12 KB |
| **Total** | **~145 KB** |

The only third-party asset fetched at load is Google Fonts
(Archivo, Roboto, IBM Plex Mono) with system-font fallbacks, so the page
remains usable if fonts fail to load.

## Network

Only two API hosts are ever contacted, both over HTTPS, both only on
an explicit user action:

- `air-quality-api.open-meteo.com` — live AQI, only when the user taps
  "Refresh live AQI" or "Detect my location".
- `generativelanguage.googleapis.com` — Gemini summary, only when the
  user has entered an API key and taps generate.

There is no polling, no background refresh, no analytics, no cookies
and no tracking. See `SECURITY.md`.

## Work per interaction

- Dragging the AQI slider updates only the number, band colour and
  theme on each `input` event; the full plan re-renders once on release
  (`change`). The same applies to the AQI number box. This fixed a
  page-jump bug in v2.2 (the plan re-rendered on every tick).
- The rule engine is pure arithmetic over a 42-city table — no work is
  repeated or cached unnecessarily, and there is nothing to cache: a
  plan computes in well under a millisecond.
- The Gemini call is made at most once per explicit generate tap, with
  an `AbortController` so a stale request cannot overwrite a newer one.

## Test speed

The full suite (`npm test`, Node built-in runner, zero dependencies)
completes in under a second on a normal machine. See `TESTING.md`.
