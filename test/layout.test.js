import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = ["style.css", "controls.css", "wallet.css"]
  .map((name) =>
    fs.readFileSync(new URL(`../css/${name}`, import.meta.url), "utf8"),
  )
  .join("\n");
const compactHtml = html.replace(/\s+/g, " "),
  compactCss = css.replace(/\s+/g, "");
test("semantic top and control rails surround the true-widescreen stage with exact bindings", () => {
  assert.match(
    html,
    /<div id="cabinet">\s*<section id="top-rail" aria-label="Game status and controls">[\s\S]*?id="topbuttons"[\s\S]*?id="music-toggle"[\s\S]*?<section id="wallet-rail" aria-label="Wallet connection status">[\s\S]*?<\/section>\s*<\/section>\s*<button id="fullscreen"[^>]*>FULL SCREEN<\/button>\s*<main>/,
  );
  assert.match(
    html,
    /<\/main>\s*<section id="controls-rail" aria-label="Game controls">/,
  );
  for (const text of [
    "MOVE",
    "WASD",
    "ARROWS",
    "FIRE",
    "SPACE",
    "Z",
    "BOOST",
    "LEFT SHIFT",
    "MISSILES",
    "X",
    "RIGHT SHIFT",
    "PAUSE",
    "P",
    "ESC",
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<strong>RESTART<\/strong>|<kbd>R<\/kbd>/);
  assert.doesNotMatch(html, /CHANGE WEAPONS|<kbd>[123]<\/kbd>|data-upgrade=|SHOOT ENEMIES|COLLECT DROPS|ARSENAL AUTO-INSTALLS/);
  assert.match(html, /<button id="restart">RESTART RUN<\/button>/);
  assert.match(compactHtml, /id="game" width="2276" height="1280"/);
  assert.match(compactHtml, /id="portrait-hud" width="780" height="168"/);
});
test("cabinet fits stage between matching non-overlapping rails and mobile compacts them", () => {
  assert.match(
    compactCss,
    /#top-rail\{[^}]*display:flex[^}]*overflow:hidden/,
  );
  assert.match(compactCss, /#cabinetmain\{[^}]*aspect-ratio:16\/9/);
  assert.match(
    compactCss,
    /@media[^\{]*(pointer:coarse|max-height:560px)[\s\S]*?#controls-rail\{[^}]*display:none/,
  );
  assert.match(compactCss, /#wallet-rail\{[^}]*min-height:[^;}]+/);
  assert.match(css, /overflow:hidden/);
});

test("desktop control rail has six equal arcade command bays", () => {
  assert.equal((html.match(/<div class="control(?: system)?">/g) || []).length, 6);
  assert.match(compactCss, /#controls-rail\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.doesNotMatch(compactCss, /\.control\.system\{display:grid/);
  assert.match(compactCss, /canvas\{image-rendering:auto\}/);
});

test("wallet phones use a true portrait shell with a separate safe-area control deck", () => {
  assert.match(html, /content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"/);
  assert.doesNotMatch(html, /rotate-device|landscape-override|js\/orientation\.js/);
  assert.doesNotMatch(compactCss, /mobile-landscape|orientation-ready/);
  assert.match(compactCss, /@media\(pointer:coarse\),\(max-width:700px\)/);
  assert.match(compactCss, /html,body\{[^}]*min-height:100svh[^}]*height:100dvh/);
  assert.match(compactCss, /#cabinet\{[^}]*height:calc\(100dvh[^}]*display:grid[^}]*grid-template-rows:44pxminmax\(0,1fr\)148px/);
  assert.match(compactCss, /#cabinetmain\{[^}]*height:min\(100vw,calc\(100dvh-192px\)\)[^}]*aspect-ratio:auto[^}]*align-self:start/);
  assert.match(compactCss, /#cabinetmain#game\{[^}]*position:absolute[^}]*width:177\.8125%[^}]*height:100%[^}]*translateX\(var\(--portrait-camera-x,0px\)\)/);
  assert.match(compactCss, /#cabinetmain#portrait-hud\{[^}]*display:block[^}]*width:100%[^}]*height:84px[^}]*transform:none/);
  assert.match(compactCss, /#touch\{[^}]*position:fixed[^}]*bottom:env\(safe-area-inset-bottom\)[^}]*display:flex/);
  assert.match(compactCss, /#start:not\(\.hidden\)~#touch,#end:not\(\.hidden\)~#touch\{display:none\}/);
  assert.match(compactCss, /#controls-rail\{display:none\}/);
});

test("portrait camera is wired to the live player without changing world mechanics", () => {
  const main = fs.readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(main, /from "\.\/portrait-camera\.js(?:\?[^\"]+)?"/);
  assert.match(main, /syncPortraitCamera\(xe, e\.player/);
  assert.match(main, /syncPortraitHud\(e, portraitHud/);
});

test("runtime-classified handhelds use a full-viewport landscape shell instead of the phone crop", () => {
  assert.match(compactCss, /html\.handheld-landscape/);
  assert.doesNotMatch(compactCss, /@media\(pointer:coarse\)and\(min-aspect-ratio:4\/3\)and\(min-width:701px\)/);
  assert.match(compactCss, /#cabinet\{[^}]*position:relative[^}]*width:100vw[^}]*height:100dvh[^}]*display:block/);
  assert.match(compactCss, /#cabinetmain\{[^}]*width:min\(100vw,calc\(100dvh\*1\.778125\)\)[^}]*aspect-ratio:16\/9/);
  assert.match(compactCss, /#controls-rail\{[^}]*position:absolute[^}]*bottom:0[^}]*display:grid[^}]*height:72px/);
  assert.match(compactCss, /#touch\{display:none!important\}/);
  assert.match(compactCss, /#fullscreen\{display:flex/);
  assert.doesNotMatch(compactCss, /perfect-core-test-banner/);
});

test("control rail documents MSI Claw, keyboard, and mouse mappings without becoming a menu", () => {
  for (const text of [
    "L STICK", "D-PAD", "A", "B", "X", "LB", "RB", "RT", "MENU", "VIEW",
    "LEFT CLICK", "RIGHT CLICK",
  ]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes("MOUSE Y"), "mouse movement is not advertised");
  assert.match(html, /<button id="fullscreen"[^>]*>FULL SCREEN<\/button>/);
  assert.match(html, /<script type="module" src="js\/handheld-layout\.js"><\/script>/);
  assert.match(html, /<script type="module" src="js\/fullscreen\.js\?v=fullscreen-visible-v5"><\/script>/);
});

test("narrow game-over compaction keeps paid Continue and Restart in the clipped stage", () => {
  assert.match(compactCss, /@media\(max-width:480px\)[\s\S]*?#end\.eyebrow,#end#end-copy,#end#end-best\{display:none\}/);
  assert.match(compactCss, /@media\(max-width:480px\)[\s\S]*?#continue-purchase\{[^}]*padding-block:3px[^}]*margin:2px0/);
});
