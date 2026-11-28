/**
 * Vayu — rule engine (v2.3).
 *
 * Pure logic, no DOM and no network: Indian CPCB AQI bands, CPCB sub-index
 * conversion for live Open-Meteo readings, nearest-city lookup, day-plan
 * generation, impact statistics and the symptoms / precautions content.
 * Tested by tests/rule-engine.test.js — run with `npm test`.
 */
(function (global) {
  "use strict";

  /** The Indian CPCB scale caps at 500; anything above is Beyond Index. */
  const AQI_MAX = 500;

  /** Mean Earth radius, used by the haversine distance in findNearestCity. */
  const EARTH_RADIUS_KM = 6371;

  const GOOGLE_COLORS = {
    blue: "#4285F4",
    red: "#EA4335",
    yellow: "#FBBC05",
    green: "#34A853"
  };

  /* 6 Indian quick-pick cities (Hyderabad is default) — lat/lon added for V2 live AQI */
  const QUICK_CITIES = [
    { name: "Hyderabad", region: "Telangana, India", preset: 118, note: "typical late-November day", lat: 17.385, lon: 78.4867 },
    { name: "Delhi", region: "NCR, India", preset: 287, note: "typical late-November day", lat: 28.6139, lon: 77.209 },
    { name: "Mumbai", region: "Maharashtra, India", preset: 142, note: "typical late-November day", lat: 19.076, lon: 72.8777 },
    { name: "Bengaluru", region: "Karnataka, India", preset: 86, note: "typical late-November day", lat: 12.9716, lon: 77.5946 },
    { name: "Chennai", region: "Tamil Nadu, India", preset: 94, note: "typical late-November day", lat: 13.0827, lon: 80.2707 },
    { name: "Kolkata", region: "West Bengal, India", preset: 178, note: "typical late-November day", lat: 22.5726, lon: 88.3639 }
  ];

  /* Built-in database of 42 cities (6 quick-picks + 36 Indian & world cities),
     all evaluated on the Indian CPCB AQI scale. */
  const CITY_DB = QUICK_CITIES.concat([
    { name: "Pune", region: "Maharashtra, India", preset: 132, lat: 18.5204, lon: 73.8567 },
    { name: "Ahmedabad", region: "Gujarat, India", preset: 168, lat: 23.0225, lon: 72.5714 },
    { name: "Jaipur", region: "Rajasthan, India", preset: 156, lat: 26.9124, lon: 75.7873 },
    { name: "Lucknow", region: "Uttar Pradesh, India", preset: 212, lat: 26.8467, lon: 80.9462 },
    { name: "Patna", region: "Bihar, India", preset: 246, lat: 25.6093, lon: 85.1376 },
    { name: "Bhopal", region: "Madhya Pradesh, India", preset: 148, lat: 23.2599, lon: 77.4126 },
    { name: "Indore", region: "Madhya Pradesh, India", preset: 138, lat: 22.7196, lon: 75.8577 },
    { name: "Nagpur", region: "Maharashtra, India", preset: 124, lat: 21.1458, lon: 79.0882 },
    { name: "Kochi", region: "Kerala, India", preset: 68, lat: 9.9312, lon: 76.2673 },
    { name: "Coimbatore", region: "Tamil Nadu, India", preset: 74, lat: 11.0168, lon: 76.9558 },
    { name: "Visakhapatnam", region: "Andhra Pradesh, India", preset: 104, lat: 17.6868, lon: 83.2185 },
    { name: "Vijayawada", region: "Andhra Pradesh, India", preset: 112, lat: 16.5062, lon: 80.648 },
    { name: "Surat", region: "Gujarat, India", preset: 146, lat: 21.1702, lon: 72.8311 },
    { name: "Kanpur", region: "Uttar Pradesh, India", preset: 228, lat: 26.4499, lon: 80.3319 },
    { name: "Chandigarh", region: "Chandigarh, India", preset: 174, lat: 30.7333, lon: 76.7794 },
    { name: "London", region: "United Kingdom", preset: 42, lat: 51.5074, lon: -0.1278 },
    { name: "Paris", region: "France", preset: 48, lat: 48.8566, lon: 2.3522 },
    { name: "Berlin", region: "Germany", preset: 38, lat: 52.52, lon: 13.405 },
    { name: "New York", region: "United States", preset: 44, lat: 40.7128, lon: -74.006 },
    { name: "Los Angeles", region: "United States", preset: 72, lat: 34.0522, lon: -118.2437 },
    { name: "Chicago", region: "United States", preset: 52, lat: 41.8781, lon: -87.6298 },
    { name: "Toronto", region: "Canada", preset: 36, lat: 43.6532, lon: -79.3832 },
    { name: "Sydney", region: "Australia", preset: 28, lat: -33.8688, lon: 151.2093 },
    { name: "Melbourne", region: "Australia", preset: 26, lat: -37.8136, lon: 144.9631 },
    { name: "Tokyo", region: "Japan", preset: 46, lat: 35.6762, lon: 139.6503 },
    { name: "Singapore", region: "Singapore", preset: 58, lat: 1.3521, lon: 103.8198 },
    { name: "Dubai", region: "UAE", preset: 88, lat: 25.2048, lon: 55.2708 },
    { name: "Beijing", region: "China", preset: 164, lat: 39.9042, lon: 116.4074 },
    { name: "Shanghai", region: "China", preset: 118, lat: 31.2304, lon: 121.4737 },
    { name: "Seoul", region: "South Korea", preset: 82, lat: 37.5665, lon: 126.978 },
    { name: "Bangkok", region: "Thailand", preset: 96, lat: 13.7563, lon: 100.5018 },
    { name: "Jakarta", region: "Indonesia", preset: 142, lat: -6.2088, lon: 106.8456 },
    { name: "Karachi", region: "Pakistan", preset: 196, lat: 24.8607, lon: 67.0011 },
    { name: "Lahore", region: "Pakistan", preset: 264, lat: 31.5204, lon: 74.3587 },
    { name: "Dhaka", region: "Bangladesh", preset: 208, lat: 23.8103, lon: 90.4125 },
    { name: "Kathmandu", region: "Nepal", preset: 154, lat: 27.7172, lon: 85.324 }
  ]);

  CITY_DB.forEach(function (c) {
    if (!c.region) c.region = "India";
    if (!c.note) c.note = "typical late-November day";
  });

  /* Indian CPCB AQI scale (0-500 in 6 bands; >500 clamps to Hazardous 401-500).
     Colours strictly step Green (#34A853) -> Yellow (#FBBC05) -> Red (#EA4335). */
  const BANDS = [
    {
      min: 0,
      max: 50,
      name: "Good",
      cpcbName: "Good",
      color: "#34A853",
      desc: "Air quality is satisfactory and poses little or no risk. A normal day — enjoy being outdoors.",
      guidance: [
        "Outdoor exercise, walks and play are fine for everyone.",
        "Open windows and cross-ventilate the home freely.",
        "A good day to air out bedding and deep-clean."
      ]
    },
    {
      min: 51,
      max: 100,
      name: "Moderate",
      cpcbName: "Satisfactory",
      color: "#FBBC05",
      desc: "Air quality is acceptable on the CPCB Satisfactory range. Unusually sensitive people may notice mild discomfort during prolonged outdoor exertion.",
      guidance: [
        "Everyone can be outdoors as normal.",
        "Sensitive members: keep very long, intense outdoor workouts a little shorter.",
        "Ventilate the home, ideally mid-morning when traffic dips."
      ]
    },
    {
      min: 101,
      max: 200,
      name: "Unhealthy for Sensitive Groups",
      cpcbName: "Moderate (CPCB 101–200)",
      color: "#FBBC05",
      desc: "Children, elderly people and anyone with asthma, heart or other sensitivities may feel breathing discomfort. General public is less affected.",
      guidance: [
        "Sensitive members: shorten outdoor time and prefer light activity.",
        "Keep reliever inhalers and prescribed medication handy.",
        "Close windows during peak traffic hours; ventilate mid-day instead."
      ]
    },
    {
      min: 201,
      max: 300,
      name: "Unhealthy",
      cpcbName: "Poor (CPCB 201–300)",
      color: "#EA4335",
      desc: "Everyone may begin to experience breathing discomfort on prolonged exposure; sensitive groups face sharper effects. Budget outdoor time strictly.",
      guidance: [
        "Move exercise and children's play indoors.",
        "Wear a well-fitted N95/KN95 for any outdoor trip over ~15 minutes.",
        "Run a purifier if you have one; otherwise seal the bedroom and wet-mop."
      ]
    },
    {
      min: 301,
      max: 400,
      name: "Very Unhealthy",
      cpcbName: "Very Poor (CPCB 301–400)",
      color: "#EA4335",
      desc: "Respiratory illness risk rises for everyone on prolonged exposure, and heart/lung symptoms intensify. Minimise time outside and protect indoor air.",
      guidance: [
        "Avoid outdoor exertion entirely; postpone non-essential trips.",
        "N95/KN95 for any essential outing, for every family member.",
        "Keep windows shut all day; cook with lids on and exhaust running."
      ]
    },
    {
      min: 401,
      max: 500,
      name: "Hazardous",
      cpcbName: "Severe (CPCB 401–500)",
      color: "#EA4335",
      desc: "Health warning of emergency conditions: affects healthy people and seriously impacts those with existing conditions. Treat today as a shelter-in-place air day.",
      guidance: [
        "Stay indoors; cancel outdoor plans, walking school runs, and deferrable errands.",
        "Seal gaps under doors and run air purification in the room you occupy.",
        "Watch for breathlessness, chest tightness or wheezing — seek medical care promptly if they appear."
      ]
    }
  ];

  /* How strongly each band tints the app: soft / tint1 / tint2 mix ratios
     against the page base colour, indexed by band (0 Good … 5 Hazardous). */
  const THEME_RATIOS = [
    { soft: 0.18, tint1: 0.12, tint2: 0.05 }, // 0: Good (Green)
    { soft: 0.24, tint1: 0.16, tint2: 0.07 }, // 1: Moderate (Yellow)
    { soft: 0.36, tint1: 0.24, tint2: 0.11 }, // 2: Sensitive Groups (Yellow)
    { soft: 0.18, tint1: 0.11, tint2: 0.05 }, // 3: Unhealthy (Red)
    { soft: 0.26, tint1: 0.17, tint2: 0.08 }, // 4: Very Unhealthy (Red)
    { soft: 0.36, tint1: 0.24, tint2: 0.11 }  // 5: Hazardous (Red)
  ];

  /**
   * Mix an exact Google hex with a solid base hex (#FFFFFF or #202124) so all
   * surface tints are 100% opaque solid colors (zero translucency / glass).
   */
  function mixHex(baseHex, accentHex, ratio) {
    function parse(h) {
      const clean = h.replace("#", "");
      return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16)
      ];
    }
    const b = parse(baseHex);
    const a = parse(accentHex);
    const out = b.map(function (bv, i) {
      return Math.round(bv * (1 - ratio) + a[i] * ratio)
        .toString(16)
        .padStart(2, "0");
    });
    return "#" + out.join("").toUpperCase();
  }

  function buildSolidTheme(bandIdx, isDark) {
    const color = BANDS[bandIdx].color;
    const ratios = THEME_RATIOS[bandIdx];
    const base = isDark ? "#202124" : "#FFFFFF";
    const onBand = color === "#EA4335" ? "#FFFFFF" : "#202124";
    return {
      band: color,
      strong: color,
      soft: mixHex(base, color, ratios.soft),
      tint1: mixHex(base, color, ratios.tint1),
      tint2: mixHex(base, color, ratios.tint2),
      page: base,
      onBand: onBand
    };
  }

  const THEMES = BANDS.map(function (_b, idx) {
    return {
      light: buildSolidTheme(idx, false),
      dark: buildSolidTheme(idx, true)
    };
  });

  const MEMBER_LABELS = {
    children: "children under 12",
    elderly: "elderly (60+)",
    asthma: "asthma / respiratory condition",
    pregnant: "a pregnant member",
    heart: "heart / cardiovascular sensitivity",
    other: "other smoke / allergy sensitivities"
  };

  const COMMUTE_LABELS = {
    car: "car (petrol/diesel)",
    bike: "bike / scooter",
    auto: "auto-rickshaw / cab",
    metro: "metro / bus",
    walk: "walking / cycling",
    wfh: "working from home"
  };

  const FUEL_LABELS = {
    lpg: "LPG",
    induction: "induction / electric",
    biomass: "wood / biomass chulha",
    kerosene: "kerosene stove"
  };

  const HOME_LABELS = {
    apartment: "apartment",
    independent: "independent house",
    studio: "studio / 1 RK",
    pg: "hostel / PG room"
  };

  /* CO2 per passenger-km (kg), planning estimates */
  const CO2 = { car: 0.19, bike: 0.09, auto: 0.11, metro: 0.02, walk: 0, wfh: 0 };
  const TRIP_KM = 12;

  function createDefaultState() {
    return {
      city: "Hyderabad",
      aqi: 118,
      aqiSource: "preset",
      members: {},
      commute: "metro",
      fuel: "lpg",
      home: "apartment",
      purifier: "no",
      planGenerated: false,
      /* V2 live AQI fields */
      liveAqi: null,
      livePm25: null,
      livePm10: null,
      liveUpdatedAt: null
    };
  }

  /**
   * Band index (0–5) for an AQI. The Indian CPCB scale caps at 500: anything
   * above 500 is Beyond Index, clamped to the Hazardous band (401–500) for
   * all plan logic. Invalid input is treated as 0.
   */
  function bandFor(aqi) {
    const clamped = Math.max(0, Math.min(Number(aqi) || 0, AQI_MAX));
    for (let i = 0; i < BANDS.length; i++) {
      if (clamped <= BANDS[i].max) return i;
    }
    return 5;
  }

  /** True when the AQI is above the 500 CPCB scale cap. */
  function isBeyond(aqi) {
    return Number(aqi) > AQI_MAX;
  }

  /** Display value: the number itself, or "500+" above the scale cap. */
  function displayAqi(aqi) {
    return isBeyond(aqi) ? "500+" : String(aqi);
  }

  function bandLabel(aqi) {
    if (isBeyond(aqi)) return "500+ — Beyond Index (Hazardous 401–500 guidance applies)";
    const b = BANDS[bandFor(aqi)];
    return b.name + " · CPCB " + b.min + "–" + b.max;
  }

  function memberSummary(members) {
    const m = members || {};
    const chosen = Object.keys(m).filter(function (k) { return m[k] && MEMBER_LABELS[k]; });
    if (!chosen.length) return "a general household (no sensitive members selected)";
    return chosen.map(function (k) { return MEMBER_LABELS[k]; }).join(", ");
  }

  function item(title, desc, impact, why, neutral) {
    return { title: title, desc: desc, impact: impact, why: why || "", neutral: !!neutral };
  }

  function hasAnySensitivity(m) {
    return !!(m.children || m.elderly || m.asthma || m.pregnant || m.heart || m.other);
  }

  /* ========================================================================
     V2 — CPCB Sub-Index Conversion (Indian CPCB breakpoints)
     ======================================================================== */

  /* CPCB sub-index breakpoint tables
     Each entry: [cLo, cHi, iLo, iHi]  (concentration low/high, index low/high)
     PM2.5 (µg/m³ → AQI):
       0–30 → 0–50; 31–60 → 51–100; 61–90 → 101–200; 91–120 → 201–300; 121–250 → 301–400; 250+ → 401–500.
     PM10 (µg/m³ → AQI):
       0–50 → 0–50; 51–100 → 51–100; 101–250 → 101–200; 251–350 → 201–300; 351–430 → 301–400; 430+ → 401–500. */

  const BP_PM25 = [
    [0, 30, 0, 50],
    [31, 60, 51, 100],
    [61, 90, 101, 200],
    [91, 120, 201, 300],
    [121, 250, 301, 400],
    [251, 500, 401, 500]
  ];

  const BP_PM10 = [
    [0, 50, 0, 50],
    [51, 100, 51, 100],
    [101, 250, 101, 200],
    [251, 350, 201, 300],
    [351, 430, 301, 400],
    [431, 1000, 401, 500]
  ];

  /**
   * Linear interpolation of a pollutant concentration into its CPCB
   * sub-index, using the breakpoint table for that pollutant. Concentrations
   * above the last range cap at 500.
   */
  function subIndex(conc, table) {
    const c = Math.max(0, Math.round(conc));
    for (let i = 0; i < table.length; i++) {
      const row = table[i];
      if (c <= row[1]) {
        return Math.round(((row[3] - row[2]) / (row[1] - row[0])) * (c - row[0]) + row[2]);
      }
    }
    return AQI_MAX; // above last range → cap at 500
  }

  function cpcbSubIndexPM25(conc) {
    return subIndex(conc, BP_PM25);
  }

  function cpcbSubIndexPM10(conc) {
    return subIndex(conc, BP_PM10);
  }

  /** CPCB AQI is the max of the PM2.5 and PM10 sub-indices. */
  function concentrationToAQI(pm25, pm10) {
    return Math.max(cpcbSubIndexPM25(pm25), cpcbSubIndexPM10(pm10));
  }

  /* ========================================================================
     V2 — Nearest City by Haversine Distance
     ======================================================================== */
  function haversineKm(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /** Closest directory city to a lat/lon, with its distance in whole km. */
  function findNearestCity(lat, lon) {
    let best = null;
    let bestDist = Infinity;
    CITY_DB.forEach(function (c) {
      const d = haversineKm(lat, lon, c.lat, c.lon);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    });
    return { city: best, distKm: Math.round(bestDist) };
  }

  /* ========================================================================
     V2 — Symptoms, Precautions & When to See a Doctor
     ======================================================================== */

  /* Symptoms and precautions are data, indexed by band (0 Good … 5 Hazardous),
     so the band logic stays in one place and the wording is easy to review. */
  const SYMPTOMS_BY_BAND = [
    ["None expected — air quality is satisfactory."],
    ["Mild throat or eye irritation possible in unusually sensitive people during prolonged outdoor exertion."],
    [
      "Coughing, throat irritation, and shortness of breath on exertion — especially in sensitive groups.",
      "Eye irritation and runny nose may occur outdoors."
    ],
    [
      "Persistent cough, wheezing, breathlessness, and chest discomfort for most people on prolonged exposure.",
      "Headaches and fatigue from sustained poor air."
    ],
    [
      "Symptoms of lower bands worsen and last longer — persistent cough, wheezing, breathlessness even at mild exertion.",
      "Chest tightness, throat burning, and pronounced fatigue."
    ],
    [
      "Severe breathlessness, tight chest, worsening wheezing and cough even at rest.",
      "Dizziness, nausea, and extreme fatigue possible in extended exposure."
    ]
  ];

  const PRECAUTIONS_BY_BAND = [
    ["No special precautions needed. Enjoy outdoor activities freely."],
    [
      "Sensitive members: keep very long, intense outdoor workouts a little shorter.",
      "Ventilate the home mid-morning when traffic dips."
    ],
    [
      "Sensitive members: shorten outdoor time and prefer light activity.",
      "Keep reliever inhalers and prescribed medication handy.",
      "Close windows during peak traffic hours; ventilate mid-day instead."
    ],
    [
      "Move exercise and children's play indoors.",
      "Wear a well-fitted N95/KN95 for any outdoor trip over ~15 minutes.",
      "Run a purifier if you have one; otherwise seal the bedroom and wet-mop."
    ],
    [
      "Avoid outdoor exertion entirely; postpone non-essential trips.",
      "N95/KN95 for any essential outing, for every family member.",
      "Keep windows shut all day; cook with lids on and exhaust running."
    ],
    [
      "Stay indoors; cancel outdoor plans, walking school runs, and deferrable errands.",
      "Seal gaps under doors and run air purification in the room you occupy.",
      "N95/KN95 mask for any unavoidable step outside — for every family member."
    ]
  ];

  const DOCTOR_TRIGGERS = [
    "Symptoms lasting more than 24–48 hours without improvement.",
    "Needing the reliever inhaler more often than prescribed.",
    "Breathlessness at rest.",
    "Chest pain or tightness.",
    "Lips or fingernails turning blue.",
    "Confusion or drowsiness.",
    "A child or elderly person getting worse despite staying indoors.",
    "See a doctor promptly; for severe breathlessness, chest pain, or blue lips, seek urgent / emergency care now."
  ];

  const SYMPTOMS_DISCLAIMER = "General information only — not medical advice. If you are worried about symptoms, consult a healthcare professional.";

  /**
   * Symptoms, precautions and doctor triggers for a band, with extra
   * warnings for the household's sensitive members (band 2 and above).
   */
  function buildSymptomsContent(bandIdx, members) {
    const m = members || {};
    const idx = Math.max(0, Math.min(5, bandIdx));
    const symptoms = SYMPTOMS_BY_BAND[idx].slice();
    const precautions = PRECAUTIONS_BY_BAND[idx].slice();

    /* Sensitivity-specific symptom warnings */
    if (m.asthma && idx >= 2) {
      symptoms.push("Asthma: needing the reliever inhaler more often than prescribed; nocturnal cough or wheeze may worsen.");
    }
    if (m.heart && idx >= 2) {
      symptoms.push("Heart sensitivity: palpitations, unusual chest pressure, or breathlessness at lower exertion than normal.");
    }
    if (m.elderly && idx >= 2) {
      symptoms.push("Elderly: increased breathlessness, fatigue, or confusion — symptoms may appear later but progress faster.");
    }
    if (m.children && idx >= 2) {
      symptoms.push("Children: rapid breathing, persistent cough, irritability, or reluctance to play outdoors — take seriously as developing lungs are more vulnerable.");
    }

    /* Sensitivity-specific precautions */
    if (m.asthma && idx >= 2) {
      precautions.push("Asthma: keep reliever inhaler within arm's reach; review your doctor's action plan.");
    }
    if (m.pregnant && idx >= 2) {
      precautions.push("Pregnant member: limit outdoor exposure, wear a snug N95 for necessary trips.");
    }

    return {
      symptoms: symptoms,
      precautions: precautions,
      doctorTriggers: DOCTOR_TRIGGERS.slice(),
      disclaimer: SYMPTOMS_DISCLAIMER
    };
  }

  /* ========================================================================
     Day plan — one builder per section, so each part of the day is small
     enough to read and test on its own. buildPlan assembles them in order.
     ======================================================================== */

  function buildMorningSection(state, severity, members) {
    const morning = [];
    if (severity <= 1) {
      morning.push(item(
        "Start with open windows and a normal morning walk",
        "Cross-ventilate the home for 30–45 minutes before traffic builds, and keep everyone's usual outdoor routine — the air supports it today.",
        "Health benefit",
        "Fresh-air exchange clears overnight indoor CO₂ and moisture build-up."
      ));
    } else if (severity === 2) {
      morning.push(item(
        "Shift the morning walk to after 9:30 am",
        "Early-morning air traps winter smog near the ground. By mid-morning, sunlight and breeze usually disperse it, so the same walk costs less exposure.",
        "~20–30% less PM2.5 on the walk",
        "Same exercise, cleaner hour — no routine lost."
      ));
      morning.push(item(
        "Ventilate briefly, mid-morning only",
        "Open windows for 15–20 minutes around 10–11 am instead of at dawn, then close them before the evening traffic peak.",
        "Cleaner indoor air exchange",
        "Times ventilation to the day's cleanest window."
      ));
    } else {
      morning.push(item(
        "Keep windows shut and exercise indoors",
        "Skip the outdoor walk/run today. Do yoga, stretching or a home workout instead — at this band, an hour of outdoor exercise can mean breathing several times more PM2.5 than resting indoors.",
        "~50–70% less AM exposure",
        "Indoor air on a sealed day is substantially cleaner than street air."
      ));
      morning.push(item(
        "N95/KN95 before anyone steps out",
        "Fit masks before leaving — including for the school run and short errands. Check the nose seal; a loose mask protects far less.",
        "Up to ~90% particle filtration",
        "A well-fitted N95 filters the large majority of fine PM2.5 particles."
      ));
    }

    if (isBeyond(state.aqi)) {
      morning.push(item(
        "500+ Beyond Index: treat today as a stay-indoors emergency day",
        "This reading exceeds the 500 CPCB scale cap, so the most protective Hazardous (401–500) guidance applies without exceptions: keep everyone indoors, run purification in the room you occupy (or use your sealed clean room), wear a well-fitted N95 for any unavoidable step outside, and skip all outdoor exercise. Seek prompt medical advice if any sensitive member develops breathlessness, wheezing or chest tightness.",
        "Maximum protection — off the scale",
        "No band exists above 500; clamping to Hazardous (401–500) delivers the ceiling of protection."
      ));
    }

    if (members.children) {
      if (severity >= 3) {
        morning.push(item(
          "Children: indoor start, escorted school run",
          "No outdoor play before school today. Use a vehicle with windows up and AC on recirculation, and request indoor assembly/PT at school.",
          "Protects developing lungs",
          "Children breathe faster per body weight, so polluted air delivers a larger dose."
        ));
      } else if (severity === 2) {
        morning.push(item(
          "Children: shorten pre-school outdoor play",
          "Keep outdoor play under ~45 minutes this morning and steer away from the main-road side of parks or playgrounds.",
          "~25% less play-time exposure",
          "Distance from traffic exhaust is one of the strongest exposure levers for kids."
        ));
      } else {
        morning.push(item(
          "Children: full outdoor play is fine",
          "No restrictions needed today — a great day for the park and outdoor sports.",
          "Health benefit",
          "Outdoor play supports fitness and vitamin D on clean-air days.",
          true
        ));
      }
    }

    if (members.elderly) {
      if (severity >= 2) {
        morning.push(item(
          "Elderly: move the morning walk indoors or to mid-morning",
          "Replace the dawn walk with indoor corridor walking, gentle stretching, or a short 10 am stroll on a quiet lane.",
          "Lower cardiac & lung strain",
          "Cold smog plus exertion raises heart and blood-pressure stress in older adults."
        ));
      } else {
        morning.push(item(
          "Elderly: keep the morning walk, usual route",
          "Air is good today. Regular moderate walking supports heart, balance and joint health.",
          "Health benefit",
          "Consistency on clean-air days builds resilience.",
          true
        ));
      }
    }

    if (members.asthma) {
      morning.push(item(
        "Asthma: morning symptom + inhaler check",
        "Check morning breathing or peak-flow, verify the reliever inhaler is packed and in-date, and review your doctor's action plan before anyone leaves home.",
        "Early-warning safety net",
        "Most severe flare-ups follow a morning of creeping symptoms."
      ));
      if (severity >= 3) {
        morning.push(item(
          "Asthma: hard rule — no outdoor exertion today",
          "At this band, outdoor exercise is a direct trigger. Keep all physical activity indoors and keep any essential trip short, masked and unhurried.",
          "Trigger avoided entirely",
          "Cold polluted air during exertion is a primary asthma-attack trigger."
        ));
      }
    }

    if (members.pregnant && severity >= 2) {
      morning.push(item(
        "Pregnant member: keep outdoor time short and masked",
        "Limit outdoor exposure this morning, wear a snug N95 for necessary trips, and choose gentle indoor prenatal movement.",
        "Reduced fine-particle dose",
        "Lowering PM2.5 exposure during pregnancy supports maternal and fetal health."
      ));
    }

    if (members.heart && severity >= 2) {
      morning.push(item(
        "Heart sensitivity: avoid cold-smog exertion and traffic corridors",
        "Keep morning chores and exercise indoors; fine particles trigger vascular inflammation and blood-pressure spikes under exertion.",
        "Reduces cardiovascular stress",
        "Indoor low-intensity activity avoids sudden particulate-induced cardiac load."
      ));
    }

    if (members.other && severity >= 2) {
      morning.push(item(
        "Other sensitivities: carry saline rinse & N95 mask",
        "Wear wraparound eyewear and an N95 outdoors to curb throat, sinus and eye irritation, and rinse nasal passages with plain saline on return.",
        "Reduces mucosal irritation",
        "Barrier protection plus saline rinsing clears trapped winter dust and soot."
      ));
    }

    return {
      key: "morning",
      title: "Morning routine",
      when: "6:00 – 10:00 am",
      icon: "sun",
      items: morning
    };
  }

  function buildCommuteSection(state, severity, members, sensitive) {
    const commute = [];
    const co2Save = Math.max(0, (CO2[state.commute] - CO2.metro) * TRIP_KM);
    if (state.commute === "car") {
      if (severity >= 2) {
        commute.push(item(
          "Switch today's drive to metro / bus, or carpool",
          "At this AQI, solo driving adds exhaust to the same winter smog your household breathes. Switching to metro/bus or a 3-person carpool trims both emissions and curbside pollution.",
          "Saves ~" + co2Save.toFixed(1) + " kg CO₂ today",
          "A 12 km solo car round trip emits ≈2.3 kg CO₂; metro ≈0.25 kg."
        ));
      } else {
        commute.push(item(
          "Carpool or take the metro 2–3 days this week",
          "Air is decent today — use it to lock in a cleaner commute habit and take one vehicle off neighbourhood streets.",
          "Saves ~" + co2Save.toFixed(1) + " kg CO₂ / day switched",
          "Fewer idling cars means cleaner air outside schools and homes."
        ));
      }
      commute.push(item(
        "In the car: windows up, AC on recirculation",
        "Cabin recirculation cuts in-car PM2.5 sharply in heavy traffic compared to open windows or fresh-air intake.",
        "~40–60% less in-car PM2.5",
        "Stops the cabin blower from pulling in exhaust from the bumper ahead."
      ));
    } else if (state.commute === "bike") {
      commute.push(item(
        "Two-wheeler riders breathe the highest dose — protect or switch",
        "Riders sit at exhaust height with no cabin filter. Taking metro/bus is the biggest exposure drop; if riding is unavoidable, wear an N95 under your helmet and take parallel side streets.",
        severity >= 2 ? "~50% less commute exposure" : "Lower daily exposure",
        "Side streets away from arterial buses/trucks cut roadside PM2.5 by ~20–35%."
      ));
      if (severity <= 1) {
        commute.push(item(
          "Keep riding — low-emission commute today",
          "A two-wheeler emits less than half the CO₂ of a solo car. Keep your visor down in traffic queues.",
          "Emits ~53% less CO₂ than a car",
          "Petrol two-wheeler ≈0.09 kg CO₂/km vs ≈0.19 kg/km for a car.",
          true
        ));
      }
    } else if (state.commute === "auto") {
      commute.push(item(
        "Split the trip: metro for the main leg, auto for the last mile",
        "Open cabs/autos offer zero filtration in traffic jams. Riding metro/bus for the long trunk leg and auto only for the last hop cuts exposure and emissions.",
        "~40% less commute exposure",
        "Most particulate dose accumulates on the slowest, most congested stretch."
      ));
    } else if (state.commute === "metro") {
      commute.push(item(
        "Already on the low-emission option — optimise the station walk",
        "Stick with metro/bus. Walk to the station via quiet inner lanes instead of the main arterial road, and mask on the walking leg when AQI is above 100.",
        "Emits ~89% less CO₂ than a car",
        "Metro ≈0.02 kg CO₂ per passenger-km vs ≈0.19 kg for a solo car.",
        true
      ));
      if (severity >= 3) {
        commute.push(item(
          "Shift the station walk 30–45 minutes past peak rush",
          "Travelling on shoulder hours avoids the thickest curbside tailpipe plumes on your walking leg.",
          "~15–25% less walking exposure",
          "Roadside PM2.5 spikes sharply during bumper-to-bumper rush hour."
        ));
      }
    } else if (state.commute === "walk") {
      if (severity >= 3 || (severity >= 2 && sensitive)) {
        commute.push(item(
          "Pause the long walk/cycle commute today — take metro/bus",
          "Active travel multiplies breathing rate, turning high winter AQI into a high lung dose. Take transit today and return to walking when AQI drops.",
          "~60% less commute dose",
          "Inhaled dose = concentration × breathing rate × duration."
        ));
      } else {
        commute.push(item(
          "Keep walking/cycling — reroute along green inner lanes",
          "Pick tree-lined residential streets 100–200 m away from arterial traffic to keep zero emissions with lower PM2.5.",
          "Zero CO₂ · ~20–30% less exposure",
          "Particle concentrations fall rapidly within one block of busy roads.",
          true
        ));
      }
    } else {
      commute.push(item(
        "Zero-commute day — protect it and batch errands mid-morning",
        "Working from home eliminates your entire commute footprint. Schedule any essential local errands between 11 am and 3 pm rather than during evening peak smog.",
        "Saves ~2.3 kg CO₂ today",
        "Equals a full 12 km solo petrol car round trip avoided.",
        true
      ));
    }

    if (members.children && severity >= 2 && state.commute !== "wfh") {
      commute.push(item(
        "School run: avoid walking or open-air drop-offs",
        "If children usually walk or ride open scooters, switch to a bus/shared car with windows up today.",
        "Cuts school-run dose sharply",
        "Active travel doubles minute-by-minute air intake in children."
      ));
    }

    return {
      key: "commute",
      title: "Commute — the low-emission switch",
      when: "Your travel window",
      icon: "route",
      items: commute
    };
  }

  function buildIndoorSection(state, severity) {
    const indoor = [];
    if (state.purifier === "yes") {
      indoor.push(item(
        "Run the purifier in one occupied room with doors shut",
        "Keep the purifier in the bedroom or main family room on medium/auto, and turn it on 30 minutes before bedtime so the 8-hour sleep block is clean.",
        "~50–70% lower bedroom PM2.5",
        "Purifiers work fastest in a closed room; sleep is the longest exposure block."
      ));
    } else {
      indoor.push(item(
        "Build a no-cost clean room without a purifier",
        "Designate one bedroom as the clean zone: seal the bottom door gap with a rolled towel, keep windows shut during smog peaks, and wet-mop daily. A simple box-fan + HEPA filter cube is a low-cost upgrade.",
        "~25–40% lower room PM2.5",
        "One well-sealed, damp-cleaned room outperforms leaving the whole home leaky."
      ));
    }

    if (state.home === "apartment") {
      indoor.push(item(
        "Apartment: seal the road-facing balcony and windows",
        "Use simple weather-stripping or draft stoppers on street-facing frames during peak hours; air out briefly only from the quieter courtyard side mid-day.",
        "Cuts traffic PM infiltration",
        "Most indoor smog leaks in through window gaps facing busy roads."
      ));
    } else if (state.home === "independent") {
      indoor.push(item(
        "Independent house: ventilate from the garden side, seal street side",
        "Keep front street doors/windows shut during rush hours, wet-mop entryways, and use backyard cross-ventilation only during clean mid-day windows.",
        "Cleaner cross-ventilation",
        "Choosing the quiet intake side lowers indoor dust and exhaust entry."
      ));
    } else if (state.home === "studio") {
      indoor.push(item(
        "Studio / 1 RK: control cooking fumes in the single room",
        "Run an exhaust or window fan every time you cook, keep lids on pots, and clear cooking steam right after meals before sleeping in the same air volume.",
        "Biggest single-room PM drop",
        "In compact rooms, cooking aerosols stay suspended for hours without exhaust."
      ));
    } else {
      indoor.push(item(
        "PG / hostel room: protect your personal breathing zone",
        "Keep your room window shut during traffic and evening peaks, damp-wipe your desk instead of dry-dusting, and store outdoor jackets away from your pillow.",
        "Personal-zone exposure cut",
        "You control your immediate bed-and-desk microenvironment even in shared housing."
      ));
    }

    if (state.fuel === "biomass") {
      indoor.push(item(
        "Wood / biomass chulha is today's biggest indoor PM2.5 hazard",
        "Solid-fuel smoke drives indoor PM2.5 far above outdoor smog. Keep kitchen doors closed to sleeping rooms, open a kitchen exhaust/window, keep children and elderly out while cooking, and prioritise switching to LPG or induction.",
        "Up to ~70% lower kitchen PM",
        "Biomass smoke is one of the highest preventable household PM2.5 exposures."
      ));
    } else if (state.fuel === "kerosene") {
      indoor.push(item(
        "Kerosene stove: ventilate the kitchen and plan a clean-fuel switch",
        "Kerosene releases fine soot directly at breathing height. Never cook in an unventilated room, and treat an LPG or induction upgrade as a core health step.",
        "Eliminates indoor soot source",
        "Removing kerosene combustion eliminates a steady indoor black-carbon source."
      ));
    } else if (state.fuel === "lpg") {
      indoor.push(item(
        "LPG is cleaner — still trap tadka and frying fumes",
        "Even with clean LPG, frying and tadka spike indoor PM2.5. Use pot lids, run the chimney/exhaust on high, and close the kitchen door while frying on high-AQI days.",
        "~30–50% lower cooking PM spikes",
        "Lid-on cooking traps aerosol droplets and also saves cooking gas."
      ));
    } else {
      indoor.push(item(
        "Induction / electric cooking: zero combustion at home",
        "Your kitchen adds no fuel smoke or NO₂. Keep the exhaust on briefly for steam/oil vapours and enjoy the cleanest home stove setup.",
        "Zero indoor fuel PM2.5",
        "Electric induction removes stove combustion emissions completely.",
        true
      ));
    }

    if (severity >= 2) {
      indoor.push(item(
        "Pause incense, mosquito coils and candles today",
        "Skip agarbatti, dhoop, coils and scented candles while outdoor AQI is elevated — use electric liquid vaporisers or nets instead so your home stays a clean shelter.",
        "Prevents sharp indoor PM spikes",
        "A single burning coil or incense stick can spike room PM2.5 into the Hazardous range."
      ));
      indoor.push(item(
        "Wet-mop floors instead of dry sweeping",
        "Dry brooms kick settled soot back into breathing height for over an hour. Damp mopping and wet-wiping lift dust out permanently.",
        "Removes resuspended dust",
        "Settled soot becomes airborne PM again if swept dry."
      ));
    } else {
      indoor.push(item(
        "Use the clean-air day to reset household dust",
        "Wash pillow covers, curtains and dust fan blades with windows open so accumulated winter particles leave for good.",
        "Lower indoor dust reservoir",
        "Clean soft furnishings shed far fewer particles on future smog days.",
        true
      ));
    }

    return {
      key: "indoor",
      title: "Indoor air hacks",
      when: "All day, at home",
      icon: "home",
      items: indoor
    };
  }

  function buildEveningSection(state, severity, members) {
    const evening = [];
    if (severity >= 3 || (severity >= 2 && (members.asthma || members.heart || members.elderly))) {
      evening.push(item(
        "Move evening plans strictly indoors",
        "Swap terrace walks or park visits for indoor games, reading or stretching. Winter temperature inversion traps evening traffic exhaust after sunset, pushing AQI higher after 7 pm.",
        "Avoids the day's worst smog peak",
        "Cool evening air creates a low lid that concentrates exhaust near ground level."
      ));
      evening.push(item(
        "Prep masks, meds and purifier before sleep",
        "Check purifier filter indicators, stage clean N95 masks by the door, and confirm asthma/cardiac medications are ready for tomorrow morning.",
        "Calmer, safer morning start",
        "Evening prep prevents unmasked rushing during the school and work exit."
      ));
    } else if (severity === 2) {
      evening.push(item(
        "Finish outdoor errands before 6:30 pm",
        "If stepping out in the evening, go early before cooling air and rush-hour traffic lock smog at street level. Sensitive members should wear an N95.",
        "Catches the cleaner early-evening slot",
        "Evening AQI climbs steeply once sunset cools the ground."
      ));
    } else {
      evening.push(item(
        "Enjoy the evening outdoors",
        "Air quality supports terrace time, a family walk or outdoor play — build the habit while the air is clean.",
        "Health benefit",
        "Clean-air evenings support physical activity and restorative sleep.",
        true
      ));
    }

    if (members.children && severity >= 2) {
      evening.push(item(
        "Children: shift evening play break indoors",
        "Keep the energy burn — swap outdoor tag or cycling for indoor skipping, dance or active games.",
        "Same activity, fraction of the dose",
        "Evening hours typically carry the highest outdoor PM2.5 dose for kids."
      ));
    }

    if (members.asthma) {
      evening.push(item(
        "Asthma: evening breathing check before bed",
        "Log any cough, tightness or extra inhaler puffs tonight. Two worsening evenings in a row means calling your doctor tomorrow morning — don't wait for a night attack.",
        "Catches flare-ups early",
        "Evening symptom trends predict nocturnal asthma episodes reliably."
      ));
    }

    evening.push(item(
      "Change outdoor clothes before entering the bedroom",
      "Jackets and school uniforms carry settled traffic particles indoors. Swap into clean home clothes at the door to keep sleep air clean.",
      "Cleaner 8-hour sleep zone",
      "Prevents outdoor soot from transferring onto pillows and sheets.",
      severity < 2
    ));

    return {
      key: "evening",
      title: "Evening routine",
      when: "5:00 – 10:00 pm",
      icon: "moon",
      items: evening
    };
  }

  function buildSustainableSection(state) {
    const sust = [];
    const topSwitchText = (state.fuel === "biomass" || state.fuel === "kerosene")
      ? "For your household, the #1 permanent switch is clean cooking: moving to LPG or induction removes your single largest daily indoor PM source."
      : state.commute === "car"
        ? "For your household, the #1 permanent switch is commute mode: a standing carpool or metro pass removes ~40+ kg CO₂ per month and cuts roadside smog."
        : "Your core fuel and commute choices are already low-emission. Keep them locked in as defaults and share what works with neighbours.";
    const topSwitchImpact = (state.fuel === "biomass" || state.fuel === "kerosene")
      ? "Largest permanent exposure cut"
      : state.commute === "car"
        ? "~40+ kg CO₂ / month saved"
        : "Low-emission habit lock-in";

    sust.push(item(
      "This week: commit to one structural low-emission switch",
      topSwitchText,
      topSwitchImpact,
      "Structural switches cut pollution every day without relying on willpower."
    ));
    sust.push(item(
      "Use balcony greenery as a dust buffer — with honest limits",
      "A row of hardy plants (areca palm, snake plant, money plant) on the road-facing balcony traps some coarse dust at the boundary, though houseplants alone cannot purify room air.",
      "Modest dust buffer · honest limits",
      "Boundary foliage complements sealing and filtration; it never replaces them."
    ));
    sust.push(item(
      "Zero waste or leaf burning — compost instead",
      "Never burn dry leaves, garden trimmings or trash. One evening waste fire spikes PM2.5 across an entire lane; compost kitchen scraps and use municipal pickup.",
      "Protects the whole street's air",
      "Open burning is a major winter hyper-local PM2.5 spike source."
    ));
    sust.push(item(
      "Pool actions with neighbours or your RWA",
      "Share school-run carpools, advocate for anti-idling zones outside school gates, and coordinate bulk N95 or shared community clean-room setups.",
      "Multiplies household impact",
      "Community coordination turns individual habits into cleaner neighbourhood air."
    ));

    return {
      key: "sustainable",
      title: "Sustainable alternatives — beyond today",
      when: "This week & beyond",
      icon: "leaf",
      items: sust
    };
  }

  /**
   * The full personalised day plan: morning, commute, indoor, evening and
   * sustainable sections, in that order.
   */
  function buildPlan(state) {
    const severity = bandFor(state.aqi); // severity 0..5
    const members = state.members || {};
    const sensitive = hasAnySensitivity(members);
    return [
      buildMorningSection(state, severity, members),
      buildCommuteSection(state, severity, members, sensitive),
      buildIndoorSection(state, severity),
      buildEveningSection(state, severity, members),
      buildSustainableSection(state)
    ];
  }

  /* Planning-estimate baselines per band (0 Good … 5 Hazardous). These are
     estimates for the impact display, not sensor measurements. */
  const EXPOSURE_BASE_BY_BAND = [8, 14, 26, 38, 46, 52];
  const OUTDOOR_AVOIDED_BASE_BY_BAND = [0, 20, 55, 95, 130, 160];
  const EXPOSURE_CAP = 65;

  /**
   * Estimated impact of following the plan: % lower PM2.5 exposure, kg CO₂
   * saved on the commute, and minutes of high-exposure outdoor time avoided.
   */
  function computeStats(state) {
    const severity = bandFor(state.aqi);
    const m = state.members || {};
    let exposure = EXPOSURE_BASE_BY_BAND[severity];
    if (m.asthma) exposure += 4;
    if (m.children || m.elderly || m.heart) exposure += 2;
    if (state.purifier === "yes") exposure += 6;
    if (state.fuel === "biomass" || state.fuel === "kerosene") exposure += 4;
    exposure = Math.min(exposure, EXPOSURE_CAP);
    const co2Save = Math.max(0, (CO2[state.commute] - CO2.metro) * TRIP_KM);
    let outdoor = OUTDOOR_AVOIDED_BASE_BY_BAND[severity];
    if (hasAnySensitivity(m) && severity >= 2) outdoor += 15;
    return {
      exposure: exposure,
      co2: Number(co2Save.toFixed(1)),
      outdoor: outdoor
    };
  }

  function planAsText(state, aiSummary) {
    const lines = [];
    lines.push("VAYU — YOUR PERSONALISED DAY PLAN");
    lines.push(
      state.city +
      " · AQI " + displayAqi(state.aqi) +
      " (" + bandLabel(state.aqi) + ") · " +
      (state.aqiSource === "live"
        ? "Live — Open-Meteo CAMS model estimate"
        : state.aqiSource === "preset"
          ? "indicative preset, not a live reading"
          : "AQI entered by you") +
      (isBeyond(state.aqi) ? " · raw value " + state.aqi + " clamped to Hazardous (401–500)" : "")
    );
    lines.push(
      "Household: " + memberSummary(state.members) +
      " · Commute: " + COMMUTE_LABELS[state.commute] +
      " · Cooking: " + FUEL_LABELS[state.fuel] +
      " · Home: " + HOME_LABELS[state.home] +
      " · Purifier: " + (state.purifier === "yes" ? "Yes" : "No")
    );
    const stats = computeStats(state);
    lines.push(
      "Estimated impact: ~" + stats.exposure + "% lower PM2.5 exposure · " +
      (stats.co2 > 0 ? "~" + stats.co2.toFixed(1) + " kg CO2 saved" : "0 kg extra commute CO2") +
      " · " + (stats.outdoor > 0 ? "~" + stats.outdoor + " min high-exposure outdoor time avoided" : "0 min outdoor restriction needed")
    );
    lines.push("");

    if (aiSummary && aiSummary.trim()) {
      lines.push("== PERSONALISED SUMMARY ==");
      lines.push(aiSummary.trim());
      lines.push("");
    }

    buildPlan(state).forEach(function (sec) {
      lines.push("== " + sec.title.toUpperCase() + " (" + sec.when + ") ==");
      sec.items.forEach(function (it) {
        lines.push("• " + it.title + "  [" + it.impact + "]");
        lines.push("  " + it.desc);
        if (it.why) lines.push("  Why: " + it.why);
      });
      lines.push("");
    });
    lines.push("Impact figures are planning estimates, not sensor measurements or medical advice.");
    return lines.join("\n");
  }

  global.UAQEngine = {
    GOOGLE_COLORS: GOOGLE_COLORS,
    QUICK_CITIES: QUICK_CITIES,
    CITY_DB: CITY_DB,
    BANDS: BANDS,
    THEMES: THEMES,
    MEMBER_LABELS: MEMBER_LABELS,
    COMMUTE_LABELS: COMMUTE_LABELS,
    FUEL_LABELS: FUEL_LABELS,
    HOME_LABELS: HOME_LABELS,
    CO2: CO2,
    TRIP_KM: TRIP_KM,
    createDefaultState: createDefaultState,
    bandFor: bandFor,
    isBeyond: isBeyond,
    displayAqi: displayAqi,
    bandLabel: bandLabel,
    memberSummary: memberSummary,
    buildPlan: buildPlan,
    computeStats: computeStats,
    planAsText: planAsText,
    /* V2 exports */
    cpcbSubIndexPM25: cpcbSubIndexPM25,
    cpcbSubIndexPM10: cpcbSubIndexPM10,
    concentrationToAQI: concentrationToAQI,
    findNearestCity: findNearestCity,
    buildSymptomsContent: buildSymptomsContent
  };
})(typeof window !== "undefined" ? window : globalThis);
