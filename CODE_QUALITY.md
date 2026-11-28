# Code Quality — Vayu

How the code is organised, and what keeps it checkable.

## Structure

| File | Role |
|---|---|
| `rule-engine.js` | Pure, deterministic computation. No DOM access. Exposed as `window.UAQEngine`. |
| `gemini.js` | The Gemini call only. Exposed as `window.UAQGemini`. |
| `app.js` | DOM wiring, state, live-AQI fetch, rendering. |
| `index.html` / `styles.css` | Markup and styling. No framework. |
| `tests/*.test.js` | Node built-in `node:test`, zero test dependencies. |

The rule engine never touches the DOM and the Gemini module never
touches the rule engine's internals — the plan is computed first, then
Gemini is asked to explain it. That separation is the whole architecture.

## Readability practices (v2.3 refactor, behaviour unchanged)

- `var` → `const`/`let` throughout.
- The ~400-line `buildPlan` is split into one small builder per day
  section (`buildMorningSection`, etc.).
- Symptom and precaution `if`/`else` chains are data tables
  (`SYMPTOMS_BY_BAND` / `PRECAUTIONS_BY_BAND`).
- Magic numbers are named constants (`AQI_MAX`, `EARTH_RADIUS_KM`,
  band baselines, theme ratios).
- The Gemini call uses `async`/`await` with an `extractResponseText`
  helper; public functions carry JSDoc.
- Verified: every string and number in the refactor was diffed against
  v2.2 and is identical (see `TESTING.md`).

## Dependencies and tooling

- Zero runtime dependencies, zero build step: the site is static files.
- Tests use only the Node standard library (`node:test`, `node:assert`).
- CI (`.github/workflows/ci.yml`) runs `npm test` on every push and
  pull request on Node 20.
- `npm run test:coverage` reports line/branch/function coverage
  (v2.4: see `TESTING.md`).

## Known limits (stated honestly)

- There is no lint tool configured for this repo; style is enforced by
  review and by the test suite, not by a linter.
- The app is deliberately a static site (no framework, no TypeScript),
  so it does not get the static guarantees a typed framework provides.
  That is a scope decision for a client-only app, not an oversight:
  the pure rule engine is fully unit-tested instead.
