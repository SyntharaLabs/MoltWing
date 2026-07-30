import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { installFullscreenControl } from "../js/fullscreen.js";

const controlsCss = await readFile(new URL("../css/controls.css", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const compactCss = controlsCss.replace(/\s+/g, "");

function fixture({ active = false, supported = true } = {}) {
  const listeners = new Map();
  const button = {
    hidden: false,
    textContent: "FULL SCREEN",
    setAttribute(name, value) { this[name] = String(value); },
    addEventListener(name, fn) { listeners.set(name, fn); },
  };
  const root = {
    requestFullscreen: supported ? async () => { document.fullscreenElement = root; } : undefined,
    classList: {
      values: new Set(),
      toggle(name, force) { if (force) this.values.add(name); else this.values.delete(name); },
      contains(name) { return this.values.has(name); },
    },
  };
  const document = {
    fullscreenElement: active ? root : null,
    documentElement: root,
    getElementById(id) { return id === "fullscreen" ? button : null; },
    async exitFullscreen() { this.fullscreenElement = null; },
    addEventListener(name, fn) { listeners.set(name, fn); },
  };
  return { button, document, listeners };
}

test("one explicit fullscreen toggle enters and exits on desktop and handheld", async () => {
  const { button, document, listeners } = fixture();
  installFullscreenControl(document);
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, "FULL SCREEN");
  await listeners.get("click")();
  listeners.get("fullscreenchange")();
  assert.equal(document.fullscreenElement, document.documentElement);
  assert.equal(button.textContent, "EXIT");
  assert.equal(button["aria-pressed"], "true");
  assert.equal(document.documentElement.classList.contains("fullscreen-focus"), true);
  await listeners.get("click")();
  listeners.get("fullscreenchange")();
  assert.equal(document.fullscreenElement, null);
  assert.equal(button.textContent, "FULL SCREEN");
  assert.equal(document.documentElement.classList.contains("fullscreen-focus"), false);
});

test("browser-initiated fullscreen exit restores the normal wallet and control shell", () => {
  const { button, document, listeners } = fixture({ active: true });
  installFullscreenControl(document);
  assert.equal(document.documentElement.classList.contains("fullscreen-focus"), true);
  document.fullscreenElement = null;
  listeners.get("fullscreenchange")();
  assert.equal(document.documentElement.classList.contains("fullscreen-focus"), false);
  assert.equal(button.textContent, "FULL SCREEN");
});

test("direct cabinet toggle cannot be covered by the wallet rail", () => {
  assert.match(html, /<\/section>\s*<button id="fullscreen"[^>]*>FULL SCREEN<\/button>\s*<main>/);
  const topButtons = html.match(/<div id="topbuttons">([\s\S]*?)<\/div>/)?.[1] || "";
  assert.doesNotMatch(topButtons, /id="fullscreen"/);
  assert.match(compactCss, /#fullscreen\{[^}]*display:flex[^}]*position:fixed[^}]*z-index:10002[^}]*top:60px[^}]*min-width:96px/);
  assert.match(compactCss, /html\.handheld-landscape:not\(\.fullscreen-focus\)#fullscreen\{[^}]*top:52px/);
  assert.doesNotMatch(compactCss, /perfect-core-test-banner/);
});

test("desktop and handheld fullscreen focus hide rails but retain toggle and wallet overlays", () => {
  assert.match(compactCss, /html\.fullscreen-focus#controls-rail\{display:none!important\}/);
  assert.match(compactCss, /html\.fullscreen-focus#topbuttons>\*\{display:none!important\}/);
  assert.match(compactCss, /html\.fullscreen-focus#fullscreen\{[^}]*top:8px[^}]*min-width:48px/);
  assert.match(compactCss, /html\.fullscreen-focus#cabinetmain\{[^}]*width:min\(100vw,calc\(100dvh\*1\.778125\)\)[^}]*aspect-ratio:16\/9/);
  assert.doesNotMatch(compactCss, /html\.fullscreen-focus#wallet-dialog\{[^}]*display:none/);
  assert.doesNotMatch(compactCss, /html\.fullscreen-focus#level-reward\{[^}]*display:none/);
  assert.match(html, /<div id="wallet-dialog"[\s\S]*?<section id="end"/);
});

test("unsupported fullscreen is hidden rather than presenting a dead control", () => {
  const { button, document } = fixture({ supported: false });
  installFullscreenControl(document);
  assert.equal(button.hidden, true);
});
