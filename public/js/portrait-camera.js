const WORLD_WIDTH = 1138;
const PORTRAIT_VISIBLE_WORLD_WIDTH = 640;
const PLAYER_ANCHOR_X = 120;

export function portraitCameraLeft(playerX) {
  const x = Number(playerX);
  if (!Number.isFinite(x)) return 0;
  return Math.max(
    0,
    Math.min(WORLD_WIDTH - PORTRAIT_VISIBLE_WORLD_WIDTH, x - PLAYER_ANCHOR_X),
  );
}

export function syncPortraitCamera(canvas, player, view = globalThis.window) {
  if (!canvas) return 0;
  const portrait = Boolean(
    view?.matchMedia?.("(pointer: coarse), (max-width: 700px)")?.matches,
  );
  canvas.toggleAttribute("data-portrait-camera", portrait);
  if (!portrait) {
    canvas.style.removeProperty("--portrait-camera-x");
    return 0;
  }

  const left = portraitCameraLeft(player?.x);
  const viewportWidth = canvas.parentElement?.clientWidth || view?.innerWidth || 0;
  const cssScale = viewportWidth / PORTRAIT_VISIBLE_WORLD_WIDTH;
  const offset = Number.isFinite(cssScale) ? -(left * cssScale) : 0;
  const value = `${offset.toFixed(2)}px`;
  if (canvas.style.getPropertyValue("--portrait-camera-x") !== value) {
    canvas.style.setProperty("--portrait-camera-x", value);
  }
  return left;
}

export function syncPortraitHud(source, hud, view = globalThis.window) {
  if (!source || !hud) return false;
  const portrait = Boolean(
    view?.matchMedia?.("(pointer: coarse), (max-width: 700px)")?.matches,
  );
  if (!portrait) return false;
  const context = hud.getContext?.("2d");
  if (!context) return false;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, hud.width, hud.height);
  context.drawImage(
    source,
    0,
    0,
    source.width,
    200,
    0,
    0,
    hud.width,
    hud.height,
  );
  return true;
}
