import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { playerArsenalStatus } from "../js/logic.js";

const render = await readFile(new URL("../js/render.js", import.meta.url), "utf8");

test("arsenal status names the primary weapon and independent missile equipment", () => {
  assert.deepEqual(playerArsenalStatus({ upgrades: [] }), {
    primary: "PULSE",
    owned: ["PULSE"],
    missiles: false,
    missileOwned: false,
    missileAmmo: 0,
    boosted: false,
  });
  assert.deepEqual(playerArsenalStatus({ upgrades: ["spread", "missile"], missileAmmo: 20 }), {
    primary: "SPREAD",
    owned: ["PULSE", "SPREAD"],
    missiles: true,
    missileOwned: true,
    missileAmmo: 20,
    boosted: false,
  });
  assert.deepEqual(playerArsenalStatus({ upgrades: ["spread", "missile", "laser"], missileAmmo: 7, weaponBoost: "laser", weaponBoostTime: 2 }), {
    primary: "LASER +",
    owned: ["PULSE", "SPREAD", "LASER"],
    missiles: true,
    missileOwned: true,
    missileAmmo: 7,
    boosted: true,
  });
  assert.deepEqual(playerArsenalStatus({ upgrades: [], weaponBoost: "spread", weaponBoostTime: 2 }), {
    primary: "SPREAD +",
    owned: ["PULSE"],
    missiles: false,
    missileOwned: false,
    missileAmmo: 0,
    boosted: true,
  });
});

test("HUD renders lives as a glanceable 24px ship counter in the existing arsenal bay", () => {
  assert.match(render, /S\(e, "SHIPS", 900, 24, 10, lifeColor\)/);
  assert.match(render, /R\(e, `×\$\{l\.lives\}`, 950, 48, 24, lifeColor, "right"\)/);
  assert.match(render, /lifeColor = l\.lives <= 1 \? o\.pink : o\.gold/);
  assert.doesNotMatch(render, /`LIVES ×\$\{l\.lives\}`[^\n]*, 8,/);
});

test("HUD shows active and owned guns plus exact finite missile ammunition", () => {
  assert.match(render, /playerArsenalStatus/);
  assert.match(render, /ACTIVE/);
  assert.match(render, /`OWNED \$\{arsenal\.owned\.join\(" · "\)\}`/);
  assert.match(render, /`MISSILES ×\$\{arsenal\.missileAmmo\}`/);
  assert.match(render, /MISSILES EMPTY/);
  assert.match(render, /MISSILES LOCKED/);
  assert.match(render, /arsenal\.missiles \? "#55f58a" : "#ff476f"/);
  assert.match(render, /e\.arc\([^)]*, 6, 0, Math\.PI \* 2\)/);
});
