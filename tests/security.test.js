"use strict";

/**
 * Static security tests for the Vayu source (no backend, no accounts).
 *
 * These scan the shipped JavaScript and markup for the properties
 * SECURITY.md promises: no persistent storage, no cookies, no eval,
 * HTTPS-only network, no committed API key, escaped rendering, and the
 * Gemini reply inserted as text — never as HTML. Run with `npm test`.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const jsFiles = ["app.js", "gemini.js", "rule-engine.js"];
const sources = Object.fromEntries(
  jsFiles.map((f) => [f, fs.readFileSync(path.join(root, f), "utf8")])
);
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const allJs = jsFiles.map((f) => sources[f]).join("\n");

test("no persistent storage: no localStorage anywhere in the JS", () => {
  for (const [file, src] of Object.entries(sources)) {
    assert.doesNotMatch(src, /localStorage/, `${file} must not use localStorage`);
  }
});

test("no cookies and no eval in the JS", () => {
  assert.doesNotMatch(allJs, /document\.cookie/);
  assert.doesNotMatch(allJs, /\beval\s*\(/);
});

test("every URL in the JavaScript is HTTPS", () => {
  const urls = Array.from(allJs.matchAll(/https?:\/\/[^\s"'`)\]]+/g)).map((m) => m[0]);
  assert.ok(urls.length > 0, "there should be URLs to check");
  for (const url of urls) {
    assert.ok(url.startsWith("https://"), `non-HTTPS URL found: ${url}`);
  }
});

test("network goes to exactly two API hosts", () => {
  const meteo = sources["app.js"].match(/OPEN_METEO_BASE\s*=\s*"([^"]+)"/);
  const gemini = sources["gemini.js"].match(/ENDPOINT_BASE\s*=\s*"([^"]+)"/);
  assert.ok(meteo, "OPEN_METEO_BASE defined in app.js");
  assert.ok(gemini, "ENDPOINT_BASE defined in gemini.js");
  assert.equal(meteo[1], "https://air-quality-api.open-meteo.com/v1/air-quality");
  assert.ok(
    gemini[1].startsWith("https://generativelanguage.googleapis.com/v1beta/models/"),
    `unexpected Gemini endpoint: ${gemini[1]}`
  );
});

test("no API key literal is committed in any source file", () => {
  // A real Google API key starts with AIza followed by key characters.
  // The placeholder text "AIza…" in the input's placeholder is not a key
  // (it has an ellipsis, not key characters) and must not trip this.
  const keyPattern = /AIza[0-9A-Za-z_-]{10,}/;
  for (const [file, src] of Object.entries(sources)) {
    assert.doesNotMatch(src, keyPattern, `${file} contains a key-shaped literal`);
  }
  assert.doesNotMatch(html, keyPattern, "index.html contains a key-shaped literal");
});

test("the API key lives in sessionStorage only, never on disk", () => {
  assert.match(sources["app.js"], /sessionStorage\.getItem/);
  assert.match(sources["app.js"], /sessionStorage\.setItem/);
  assert.match(sources["app.js"], /sessionStorage\.removeItem/);
  assert.match(sources["app.js"], /SESSION_KEY/);
});

test("rendering escapes interpolated strings; Gemini output is text, not HTML", () => {
  assert.match(sources["app.js"], /function escapeHtml/);
  const escapes = (sources["app.js"].match(/escapeHtml\(/g) || []).length;
  assert.ok(escapes >= 5, `escapeHtml should be used widely (found ${escapes})`);
  assert.match(
    sources["app.js"],
    /summaryEl\.textContent\s*=\s*aiText/,
    "Gemini reply must be inserted via textContent"
  );
});
