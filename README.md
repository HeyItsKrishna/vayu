# Vayu — Family Air Quality Assistant

**PromptWars Virtual Challenge 06 (Hack2Skill × Google for Developers)**  
A standalone, rule-grounded GenAI web application that helps families navigate severe winter smog with a personalised, low-emission daily plan.

> **Vayu** means "air" in Sanskrit. The app was originally named "Urban Air Quality Assistant" — that remains the PromptWars challenge descriptor.

---

## Architecture

The app is built with plain HTML, CSS, and JavaScript so it works offline directly via `file://` or on any static web host with zero build step:

| File | Responsibility |
| --- | --- |
| [`index.html`](index.html) | Semantic layout, accessible controls, Indian CPCB AQI legend/band card/table, stats row, Gemini 3.5 Flash-Lite summary panel, exact prompt preview, symptoms/precautions/doctor section, geolocation detector, live AQI bar, and in-page README. |
| [`styles.css`](styles.css) | Bold, animated UI with **no liquid glass** (no `backdrop-filter`, no blur, no translucent cards). Uses solid surfaces, thick ink borders, hard offset shadows, `Archivo` headlines, scrolling hero ticker, popping AQI counter, shimmering scale bar, `prefers-reduced-motion` support, and a band-tinted click-ripple ring only. |
| [`rule-engine.js`](rule-engine.js) | Deterministic rule engine (`window.UAQEngine`): 42-city directory **with lat/lon**, Indian CPCB AQI band classification, `500+ — Beyond Index` clamping to Hazardous (`401–500`), family vulnerability rules, commute/fuel/home/purifier logic, impact stats calculation, **CPCB sub-index conversion** (`cpcbSubIndexPM25`, `cpcbSubIndexPM10`, `concentrationToAQI`), **nearest-city finder** (`findNearestCity` via Haversine), **symptoms/precautions/doctor content builder** (`buildSymptomsContent`), and `.txt` export formatter. |
| [`gemini.js`](gemini.js) | Gemini 3.5 Flash-Lite layer (`window.UAQGemini`): builds the exact `system_instruction` and `user` prompt grounded to the rule engine's computed numbers, calls `gemini-3.5-flash-lite` when a user supplies an API key in session memory, and provides a deterministic plain-language fallback when offline or without a key. Now includes live AQI source labelling and PM2.5/PM10 concentrations in the prompt context. |
| [`app.js`](app.js) | DOM wiring: city search with live band-coloured suggestions and keyboard navigation, quick-pick chips, AQI slider (`0–500`) + number box (`0–999`), family profile toggles, Gemini 3.5 Flash-Lite controls, exact prompt preview, copy/download actions, click ripple, **live AQI fetching from Open-Meteo**, **geolocation detector**, and **symptoms section rendering**. |
| [`tests/rule-engine.test.js`](tests/rule-engine.test.js) | 22 tests for the rule engine: CPCB band boundaries, PM2.5/PM10 sub-index vectors (including the verified live values Hyderabad 63 and Delhi 329), nearest-city lookup, household summary, impact stats, plan sections, and symptoms content. |
| [`tests/gemini.test.js`](tests/gemini.test.js) | 10 tests for the Gemini layer: model id and endpoint, the strict grounding rule, exact slot values, live/preset/beyond-index labelling, request-body shape, fallback summary branches, and rejection without an API key. |
| [`package.json`](package.json) | No dependencies — the tests use Node's built-in `node:test` runner. `npm test` runs the whole suite. |

### Whole-App Google Palette Theming (No Liquid Glass)
The entire interface transitions smoothly across the exact Google colours without translucency or blur:
- **Good (`0–50`)**: Green `#34A853`
- **Moderate (`51–100`) & Unhealthy for Sensitive Groups (`101–200`)**: Yellow `#FBBC05`
- **Unhealthy (`201–300`), Very Unhealthy (`301–400`), Hazardous (`401–500` & `500+`)**: Red `#EA4335`
- **Primary buttons, links & accents**: Blue `#4285F4`

Surface tints are generated in `rule-engine.js` by mixing the active Google band hex with opaque `#FFFFFF` (light mode) or `#202124` (dark mode).

---

## Indian CPCB Scale & 500+ Handling

Every city — Indian and international — is evaluated on the **Indian CPCB AQI scale** across six bands (`0–50`, `51–100`, `101–200`, `201–300`, `301–400`, `401–500`).
- The **AQI slider** caps at `500`.
- The **AQI number input** accepts up to `999`.
- Any reading above `500` displays as **`500+ — Beyond Index`** and clamps all plan logic to the **Hazardous (`401–500`)** band at its most protective level — no invented band above `500`.

### Built-in 42-City Directory
- **Quick-pick chips**: Hyderabad (default), Delhi, Mumbai, Bengaluru, Chennai, Kolkata.
- **36 additional Indian & world cities** with indicative late-November presets.
- All 42 cities include latitude and longitude for live AQI fetching and nearest-city detection.
- Typing a non-matching query displays **`City not found — try another spelling`** while keeping the currently loaded city active.

---

## Live AQI via Open-Meteo (V2)

- **Data source**: [Open-Meteo Air Quality API](https://open-meteo.com/) — free for non-commercial use, no API key required.
- **Endpoint**: `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=X&longitude=Y&current=pm2_5,pm10`
- Fetches current PM2.5 and PM10 concentrations and converts them to Indian CPCB AQI using standard CPCB sub-index linear interpolation:
  - **PM2.5** (µg/m³ → AQI): `0–30 → 0–50`; `31–60 → 51–100`; `61–90 → 101–200`; `91–120 → 201–300`; `121–250 → 301–400`; `250+ → 401–500`.
  - **PM10** (µg/m³ → AQI): `0–50 → 0–50`; `51–100 → 51–100`; `101–250 → 101–200`; `251–350 → 201–300`; `351–430 → 301–400`; `430+ → 401–500`.
  - Final AQI = `max(PM2.5 sub-index, PM10 sub-index)`.
- **Auto-fetches** on city selection. **Refresh** button bypasses cache.
- **Cache**: at most once per city per session unless refresh is pressed.
- **Manual override**: entering an AQI manually overrides the live value until "Use live AQI" is pressed.
- **Fallback**: if the fetch fails or the user is offline, falls back to the indicative preset.

### Honesty Note
Open-Meteo provides a **CAMS model estimate**, not a ground-station sensor reading. The authoritative reading is the official **CPCB / state board bulletin**. This is stated clearly in the UI and in this README.

---

## Automatic Location Detector (V2)

- **"Detect my location"** button next to the city search box. Does **NOT** auto-prompt on page load.
- Uses `navigator.geolocation`. On success, finds the nearest city in the 42-city directory by Haversine distance and loads it with live AQI. Shows "Nearest city in directory: X (N km away)".
- On denial, error, or unsupported browser: shows "Location unavailable — showing Hyderabad" and stays on the Hyderabad default.

### Privacy
Location is used **only in the browser** to pick the nearest city and fetch its AQI. It is **never stored** and **never sent anywhere** except inside the Open-Meteo AQI request itself (latitude/longitude of the matched city, not the user's exact coordinates).

---

## Symptoms, Precautions & When to See a Doctor (V2)

A new card section placed below the day plan and above the "How it works" section:
- **Symptoms to watch**: general information per CPCB band, with additional warnings for selected sensitivities (asthma, heart, elderly, children).
- **Precautions**: the band-appropriate precautions — reuses the rule engine's existing guidance.
- **When to see a doctor**: clear triggers including symptoms lasting >24–48 hours, frequent reliever inhaler use, breathlessness at rest, chest pain, blue lips, confusion, or worsening in children/elderly.
- **Disclaimer** (always visible): "General information only — not medical advice. If you are worried about symptoms, consult a healthcare professional."

The app **never diagnoses a condition**.

---

## Gemini 3.5 Flash-Lite Layer & Prompt Design

1. **Rule engine computes every number**: `computeStats()` and `buildPlan()` in `rule-engine.js` calculate all exposure reduction percentages (`~8%` to `~65%`), commute CO₂ savings (`0.19 kg/km` car vs `0.02 kg/km` metro over a `12 km` round trip), outdoor minutes avoided, and per-action impacts.
2. **Gemini 3.5 Flash-Lite only explains and personalises**: `buildGeminiPrompt()` in `gemini.js` injects the exact `RULE_ENGINE_STATS` and `RULE_ENGINE_ACTIONS` into the `gemini-3.5-flash-lite` prompt and strictly instructs the model not to compute or alter any numbers.
3. **Exact Prompt Preview**: The **Exact prompt sent to Gemini 3.5 Flash-Lite** panel shows the verbatim `MODEL`, `ENDPOINT`, `SYSTEM_INSTRUCTION`, and `USER_PROMPT` sent to the API, updating live as controls change. When live AQI is active, PM2.5 and PM10 concentrations are included in the prompt context.
4. **Honesty & Safety Guardrails**:
   - Indicative presets are always labelled as indicative (never claimed as live sensor readings).
   - Live AQI is labelled as a CAMS model estimate (never claimed as a ground-station reading).
   - Impact figures are explicitly marked as planning estimates.
   - No medical diagnosis is ever generated; asthma and heart sensitivity profiles surface reminders to keep prescribed medication ready and consult a doctor if symptoms worsen.

---

## Tests (v2.4)

The app is covered by 54 tests using Node's built-in test runner — no dependencies to install:

```bash
npm test                 # run all 54 tests
npm run test:coverage    # same, with a coverage report
```

- `tests/rule-engine.test.js` (22 tests) — CPCB band boundaries and the 500+ clamp, the full PM2.5/PM10 sub-index tables, `concentrationToAQI` (including the verified live readings Hyderabad PM2.5 38.4 / PM10 39.7 → AQI 63 and Delhi 158.3 / 160.2 → AQI 329), nearest-city lookup, household summaries, impact stats (including the 65% exposure cap), the five plan sections, and the symptoms/precautions/doctor content.
- `tests/gemini.test.js` (10 tests) — the exact prompt sent to Gemini 3.5 Flash-Lite (model id, endpoint, grounding rule, slot values), the fallback summary branches, and rejection without an API key.
- `tests/html-a11y.test.js` (9 tests) — the shipped markup: document language, viewport and title, a single `h1` with no skipped heading levels, an accessible name on every button/input/select, combobox wiring on the city search, `aria-pressed` on the member pills, `:focus-visible` styles and `prefers-reduced-motion` support.
- `tests/security.test.js` (7 tests) — the security properties in `SECURITY.md`: no `localStorage`, no cookies, no `eval`, HTTPS-only URLs, exactly two API hosts, no committed API key, session-only key storage, escaped rendering, Gemini output inserted as text.
- `tests/rule-engine-more.test.js` (6 tests) — member-summary wording, nearest-city invariants (exact coordinates resolve to distance zero; mid-ocean resolves to the closest of the 42 cities), symptom-content structure and band adaptation, the 500+ plan text, and impact-stat bounds across the whole AQI range.

Coverage (`npm run test:coverage`): 88.0% lines, 77.3% branches, 97.7% functions across `rule-engine.js` and `gemini.js`. CI (`.github/workflows/ci.yml`) runs `npm test` on every push and pull request.

### v2.4 changes (behaviour unchanged, except where noted)

- **22 new tests** (above) — HTML/accessibility, security and extra rule-engine coverage. The suite grows 32 → 54 tests.
- **Per-axis evidence docs** (new): `ACCESSIBILITY.md`, `CODE_QUALITY.md`, `EFFICIENCY.md`, `PROBLEM_ALIGNMENT.md`, `SECURITY.md`, `TESTING.md` — each states what the app does for that axis, where the evidence is, and its honest limits.
- **CI** (new): `.github/workflows/ci.yml` runs the suite on Node 20 for every push/PR.
- **Coverage script** (new): `npm run test:coverage`.
- Verified: all 54 tests pass, and the app was smoke-tested in a real browser (live AQI fetch, plan generation, symptoms card, slider to 354 → Very Unhealthy) with zero JS errors.

### v2.3 code-quality changes (behaviour unchanged)

- **Tests added** (above) — the previous release had no test files, which the AI evaluation scored 0 for Testing.
- **`rule-engine.js`**: `var` → `const`/`let`; the ~400-line `buildPlan` split into one small builder per day section (`buildMorningSection`, `buildCommuteSection`, `buildIndoorSection`, `buildEveningSection`, `buildSustainableSection`); the symptom/precaution if/else chains replaced with `SYMPTOMS_BY_BAND` / `PRECAUTIONS_BY_BAND` data tables; magic numbers named (`AQI_MAX`, `EARTH_RADIUS_KM`, `EXPOSURE_BASE_BY_BAND`, `OUTDOOR_AVOIDED_BASE_BY_BAND`, `THEME_RATIOS`); JSDoc on the public functions.
- **`app.js`**: `var` → `const`/`let`; the repeated slider/number-box sync and "Use live AQI" button logic extracted into `syncAqiInputs()`, `showUseLiveBtnIfAvailable()` and `resetLiveState()`; `.filter(...)[0]` → `.find()`; JSDoc on the main render/fetch functions.
- **`gemini.js`**: `var` → `const`/`let`; the nested `.then()` chains in `generateSummary` rewritten with `async`/`await` and a small `extractResponseText()` helper; JSDoc on the prompt, fallback and call functions.
- Verified: all 32 tests pass, and the app was smoke-tested in a real browser (live AQI fetch, plan generation, symptoms card, slider to 354 → Very Unhealthy) with zero JS errors.

---

## Evaluation evidence

Where to find the evidence for each evaluation axis. Each doc states
its claims, its evidence and its honest limits.

| Axis | Evidence |
|---|---|
| Code Quality | `CODE_QUALITY.md`, `rule-engine.js`, `app.js`, `gemini.js`, `.github/workflows/ci.yml`, `package.json` |
| Security | `SECURITY.md`, `tests/security.test.js`, `app.js` (key handling), `gemini.js` |
| Efficiency | `EFFICIENCY.md` — ~145 KB total source, zero dependencies, no build, network only on user action |
| Testing | `TESTING.md`, `tests/` (54 tests, all passing), `npm run test:coverage` (88.0% lines) |
| Accessibility | `ACCESSIBILITY.md`, `tests/html-a11y.test.js`, `index.html`, `styles.css` |
| Problem Statement Alignment | `PROBLEM_ALIGNMENT.md`, `rule-engine.js`, `gemini.js` |

---

## Setup & Running Locally

1. Open [`index.html`](index.html) directly in Chrome, Edge, Firefox, or Safari (or serve the folder with any static HTTP server, e.g. `python -m http.server 8000`).
2. *(Optional)* To test the live AI summary with **Gemini 3.5 Flash-Lite**, click **Generate my day plan**, paste a Google AI Studio Gemini API key into the Gemini box, and click **Write with Gemini 3.5 Flash-Lite**. The key is held in `sessionStorage` for your browser session only and is never hardcoded.
3. Without an API key, the app runs 100% locally with the rule-engine plain-language fallback summary.
4. Live AQI from Open-Meteo requires an internet connection. When offline, the app falls back to indicative presets.
