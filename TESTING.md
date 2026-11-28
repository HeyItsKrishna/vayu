# Testing — Vayu

How to run the suite, what it covers, and how it was verified beyond
the unit tests.

## Running

```bash
npm test                 # all tests, Node built-in runner, zero dependencies
npm run test:coverage    # same, plus a coverage report
```

CI (`.github/workflows/ci.yml`) runs `npm test` on Node 20 for every
push and pull request.

## Suites (54 tests, all passing)

| File | Tests | Covers |
|---|---|---|
| `tests/rule-engine.test.js` | 22 | CPCB bands and 500+ clamp, full PM2.5/PM10 sub-index tables, `concentrationToAQI` incl. verified live values (Hyderabad 63, Delhi 329), 42-city directory, nearest-city, household summaries, impact stats incl. 65% cap, five plan sections, symptoms content |
| `tests/gemini.test.js` | 10 | Gemini prompt grounding and slots, fallback summary branches, rejection without an API key |
| `tests/html-a11y.test.js` | 9 | Shipped markup: lang/viewport/title, single `h1`, heading order, accessible names on every control, combobox wiring, `aria-pressed` pills, `:focus-visible` and reduced-motion CSS |
| `tests/security.test.js` | 7 | No `localStorage`/cookies/`eval`, HTTPS-only URLs, exactly two API hosts, no committed key, session-only key storage, escaped rendering, Gemini output as text |
| `tests/rule-engine-more.test.js` | 6 | Member-summary wording, nearest-city invariants, symptom structure and band adaptation, 500+ plan text, impact-stat bounds |

## Coverage

`npm run test:coverage` (Node `--experimental-test-coverage`):

| File | Lines | Branches | Functions |
|---|---|---|---|
| `gemini.js` | 87.3% | 71.8% | 87.5% |
| `rule-engine.js` | 88.2% | 78.8% | 100% |
| **All files** | **88.0%** | **77.3%** | **97.7%** |

Uncovered lines are mostly the Gemini network-error paths (they need a
live API failure to reach) and defensive branches in the plan builders.

## Browser verification

Unit tests cannot prove the page works in a browser, so every release
is also smoke-tested in real Chromium (Playwright):

1. Serve the folder over HTTP and load the page.
2. Confirm the live AQI fetch works (Hyderabad, Open-Meteo model
   estimate) and the plan generates with all five sections.
3. Confirm the symptoms card renders and the slider to 354 shows
   Very Unhealthy.
4. Confirm zero JavaScript errors in the console.

v2.4 passed this smoke test with zero JS errors (same procedure as
v2.3, which also passed). The live Gemini call with the
gemini-3.5-flash-lite model is still unverified end-to-end — it needs
a real API key entered on the deployed site.

## Live-data verification

The CPCB conversion was checked against the real Open-Meteo API:
Hyderabad PM2.5 38.4 / PM10 39.7 → CPCB AQI 63 (Moderate);
Delhi PM2.5 158.3 / PM10 160.2 → CPCB AQI 329 (Very Unhealthy).
Both values are asserted in `tests/rule-engine.test.js`.
