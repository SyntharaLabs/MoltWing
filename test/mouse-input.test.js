import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const main = fs.readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
const reticleCss = fs.readFileSync(new URL("../css/mouse-reticle.css", import.meta.url), "utf8");

test("mouse movement has no ship-motion import or state path", () => {
  assert.doesNotMatch(main, /from "\.\/mouse-input\.js"/);
  assert.doesNotMatch(main, /mouseVerticalIntent|pointerLogicalY|mouseTargetLogicalY|mouseMovementActive/);
  assert.doesNotMatch(main, /updateCanvasMouseMovement|clearCanvasMouseMovement/);
});

test("canvas pointer movement only updates the reticle while a mouse action is held", () => {
  const handler = main.match(/xe\.addEventListener\("pointermove", \(event\) => \{([\s\S]*?)\n\}\);/);
  assert.ok(handler, "pointermove handler");
  assert.doesNotMatch(handler[1], /p\.y\s*=|player\.y\s*=/);
  assert.match(handler[1], /if \(p\.fire \|\| p\.missile\) syncMouseReticle\(event\)/);
});

test("mouse buttons retain fire and missile actions", () => {
  assert.match(main, /event\.button === 0\) p\.fire = active/);
  assert.match(main, /event\.button === 2\) p\.missile = active/);
  assert.match(main, /contextmenu", \(event\) => event\.preventDefault\(\)/);
});

test("mouse firing shows only the in-canvas aim crosshair", () => {
  assert.match(reticleCss, /#game\.mouse-firing\{cursor:none\}/);
  assert.match(reticleCss, /^#mouse-reticle\{display:none!important\}$/m);
});
