"use strict";

/**
 * Static accessibility tests for the Vayu page (index.html + styles.css).
 *
 * These check the markup itself — document language, heading order,
 * accessible names on every control, combobox wiring, focus styles and
 * reduced-motion support — without a browser. Run with `npm test`.
 * The claims mirror ACCESSIBILITY.md; if the markup changes, these fail.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");

function allMatches(re, str) {
  return Array.from(str.matchAll(re));
}

test("document declares lang=en, a viewport and a non-empty title", () => {
  assert.match(html, /<html[^>]*\blang="en"/);
  assert.match(html, /<meta[^>]*name="viewport"[^>]*>/);
  const title = html.match(/<title>([^<]+)<\/title>/);
  assert.ok(title && title[1].trim().length > 10, "title should be descriptive");
});

test("exactly one h1 and headings never skip a level", () => {
  const headings = allMatches(/<h([1-6])[^>]*>/g, html).map((m) => Number(m[1]));
  assert.equal(headings.filter((h) => h === 1).length, 1, "exactly one h1");
  let prev = 0;
  for (const level of headings) {
    assert.ok(
      level <= prev + 1,
      `heading jumps from h${prev} to h${level}`
    );
    prev = level;
  }
});

test("every button has visible text or an aria-label", () => {
  const buttons = allMatches(/<button([^>]*)>([\s\S]*?)<\/button>/g, html);
  assert.ok(buttons.length > 5, "page should have several buttons");
  for (const [, attrs, inner] of buttons) {
    const text = inner.replace(/<[^>]+>/g, "").trim();
    const labelled = /aria-label="[^"]+"/.test(attrs);
    assert.ok(
      text.length > 0 || labelled,
      `button without a name: <button${attrs}>`
    );
  }
});

test("every input has an aria-label or an associated <label>", () => {
  const labelFors = new Set(
    allMatches(/<label[^>]*\bfor="([^"]+)"/g, html).map((m) => m[1])
  );
  const inputs = allMatches(/<input([^>]*)>/g, html);
  assert.ok(inputs.length > 0, "page should have inputs");
  for (const [, attrs] of inputs) {
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    const labelled =
      /aria-label="[^"]+"/.test(attrs) || (id && labelFors.has(id));
    assert.ok(labelled, `input without a name: <input${attrs}>`);
  }
});

test("every select has an associated <label>", () => {
  const labelFors = new Set(
    allMatches(/<label[^>]*\bfor="([^"]+)"/g, html).map((m) => m[1])
  );
  const selects = allMatches(/<select([^>]*)>/g, html);
  for (const [, attrs] of selects) {
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    assert.ok(id && labelFors.has(id), `select without a label: <select${attrs}>`);
  }
});

test("no image is missing alt text (the page has no <img> at all)", () => {
  const imgs = allMatches(/<img([^>]*)>/g, html);
  for (const [, attrs] of imgs) {
    assert.match(attrs, /\balt="/, `img without alt: <img${attrs}>`);
  }
});

test("city search is a wired combobox", () => {
  const input = html.match(/<input[^>]*\bid="citySearch"[^>]*>/);
  assert.ok(input, "citySearch input exists");
  assert.match(input[0], /role="combobox"/);
  assert.match(input[0], /aria-expanded="/);
  assert.match(input[0], /aria-controls="citySuggest"/);
  assert.match(input[0], /aria-autocomplete="list"/);
});

test("household member pills expose their toggle state", () => {
  const pills = allMatches(
    /<button[^>]*\bclass="pill"[^>]*>/g,
    html
  );
  assert.ok(pills.length >= 5, "member pills should exist");
  for (const [tag] of pills) {
    assert.match(tag, /aria-pressed="(true|false)"/);
    assert.match(tag, /data-member="[a-z]+"/);
  }
});

test("styles define a visible focus style and honour reduced motion", () => {
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
});
