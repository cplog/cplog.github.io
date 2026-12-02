import { createShift, stepShift, actOnShift, recordLabel, SHIFT_SIZE } from "./shift.js?v=rush-1";

const $ = id => document.getElementById(id);
const stage = $("atlasStage"), canvas = $("atlasCanvas"), still = $("atlasStill");
const chapters = [...document.querySelectorAll("[data-scene]")];
const route = [...document.querySelectorAll("[data-shot]")];
const captions = [["Overview","four connected stations"],["Documents","extract the source"],
  ["Context","connect the evidence"],["Approval","your decision"],["Production","see the result"]];
const stillNames = ["atlas-still","atlas-documents","atlas-context","atlas-approval","atlas-production"];
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const mobile = matchMedia("(max-width: 900px)");
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const run = $("runShift"), status = $("demoStatus");
const actions = { check:$("checkRecord"), ship:$("shipRecord"), hold:$("holdRecord") };
let atlas = null, visible = true, paused = reduce.matches;
let raf = 0, progress = 0, active = -1, dirty = true, frameCount = 0;
let hovered = 0, view = null, yaw = 0, snap = true, drag = null, suppressClick = false;
let lastTime = 0, viewAnchor = 0, manualReading = false, viewportWidth = innerWidth;
let shift = null, shiftPaused = false, displayedVersion = -1, saved = false;

function updateStill() {
  if (atlas || active < 0) return;
  const name = shift ? shift.lastOutcome === "bad" ? "atlas-production-flagged"
    : shift.lastOutcome === "good" ? "atlas-production-reviewed" : "atlas-still" : stillNames[active];
  still.src = "/assets/world/" + name + ".webp";
  still.alt = shift ? "Factory still. The live queue and controls below show the shift." : "Static model of " + captions[active][0].toLowerCase() + ": " + captions[active][1] + ".";
}

function getProgress() {
  const nav = document.querySelector(".nav").getBoundingClientRect().bottom;
  const stageRect = stage.getBoundingClientRect();
  if (mobile.matches && stage.dataset.mode === "3d" && stageRect.top > nav + 2) return 0;
  const top = mobile.matches && stage.dataset.mode === "3d"
    ? Math.min(innerHeight - 80, Math.max(nav, stageRect.bottom)) : nav;
  const available = Math.max(80, innerHeight - top);
  const ref = top + (mobile.matches ? Math.min(48, available * .15) : available * .40);
  const rects = chapters.map(el => el.getBoundingClientRect());
  let current = 0;
  while (current < rects.length - 1 && rects[current + 1].top <= ref) current++;
  if (current === rects.length - 1) return current;
  const span = Math.min(available * .38, rects[current].height * .46);
  return current + clamp((ref + span - rects[current + 1].top) / Math.max(1, span), 0, 1);
}
function updateChapter() {
  progress = view ?? getProgress();
  stage.dataset.progress = progress.toFixed(3);
  const shot = Math.round(progress);
  if (active === shot) return;
  active = shot;
  route.forEach((a, i) => {
    if (i === active) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  });
  updateCaption();
  updateStill();
}
function updateCaption() {
  if (active < 0) return;
  $("sceneName").textContent = shift ? "Rush Shift" : captions[active][0];
  $("sceneDetail").textContent = shift ? atlas ? "· tap Context, Gate or Hold tray" : "· use Check / Ship / Hold below" : "· " + captions[active][1];
}
function focusView(shot, immediate = false) {
  view = shot; viewAnchor = Math.round(getProgress()); manualReading = false;
  snap = immediate; readingChanged();
}
function bestScore(mode, value) {
  const key = "factory-shift-best-" + (mode ? "relaxed" : "rush");
  try {
    const stored = Number(localStorage.getItem(key));
    const best = Math.max(Number.isFinite(stored) && stored >= 0 ? stored : 0, value || 0);
    if (value !== undefined) localStorage.setItem(key, String(best));
    return best;
  } catch { return value || 0; }
}
function renderShift(force = false) {
  if (!shift || (!force && displayedVersion === shift.version)) return;
  displayedVersion = shift.version;
  const running = shift.status === "playing", front = shift.jobs[0];
  const busy = !running || shiftPaused || !!shift.checking || !!shift.out;
  stage.dataset.workflow = shiftPaused ? "paused" : shift.status;
  stage.dataset.score = String(shift.score); stage.dataset.strikes = String(shift.strikes);
  stage.dataset.resolved = String(shift.resolved); stage.dataset.queue = String(shift.jobs.length);
  stage.dataset.jam = String(shift.jam); stage.dataset.front = front ? recordLabel(front) : "";
  stage.dataset.ready = String(!!front && front.p === 1 && !busy);
  $("shiftScore").textContent = shift.score.toLocaleString("en");
  $("shiftProgress").textContent = `${shift.resolved}/${SHIFT_SIZE}`;
  $("shiftCombo").textContent = `×${Math.min(4, shift.streak + 1)}`;
  $("shiftStrikes").textContent = `${shift.strikes}/3`;
  $("scoreDelta").textContent = shift.delta;
  $("factoryPhase").textContent = shiftPaused ? "PAUSED" : !running ? shift.status === "won" ? "CLEARED" : "TRY AGAIN"
    : shift.jam ? "JAM" : shift.checking ? "CHECKING" : front?.p === 1 ? "AT GATE" : "ON BELT";
  status.textContent = shiftPaused ? "Shift paused. Take your time; resume when ready." : shift.message;
  run.textContent = running ? shiftPaused ? "Resume" : "Pause" : "Play again";
  actions.check.textContent = shift.jam ? "Repair [C]" : "Check [C]";
  actions.check.setAttribute("aria-disabled", String(busy || !front || front.checked));
  actions.ship.setAttribute("aria-disabled", String(busy || !front || front.p < 1 || shift.jam));
  actions.hold.setAttribute("aria-disabled", String(busy || !front || front.p < 1));
  $("shiftActions").hidden = !running;
  $("paceField").hidden = running;
  for (const [i, cell] of [...$("shiftQueue").children].entries()) {
    const job = shift.jobs[i];
    cell.querySelector("b").textContent = job ? String(job.id).padStart(2, "0") : "—";
    cell.querySelector("span").textContent = job ? recordLabel(job) : "Empty";
    cell.dataset.tag = job?.checked ? job.type === "conflict" ? "bad" : "good" : job?.hint ? "hint" : "unknown";
  }
  if (!running && !saved) {
    saved = true;
    const best = bestScore(shift.relaxed, shift.score);
    status.textContent = `${shift.message} ${shift.score.toLocaleString("en")} points. Best on this device: ${best.toLocaleString("en")}.`;
    run.focus({ preventScroll:true });
  }
  updateStill();
}
function act(action) {
  if (!shift || shiftPaused) return;
  if (actOnShift(shift, action)) { renderShift(); schedule(); }
}
function frameShift() {
  // Article anchor padding would push the full-height game below the viewport.
  window.scrollBy({ top:stage.getBoundingClientRect().top-document.querySelector(".nav").getBoundingClientRect().bottom, behavior:"instant" });
}
run.hidden = false;
$("paceField").hidden = false;
run.addEventListener("click", () => {
  if (shift?.status === "playing") {
    shiftPaused = !shiftPaused;
    lastTime = 0; renderShift(true); schedule(); return;
  }
  shift = createShift($("relaxedPace").checked);
  shiftPaused = false; displayedVersion = -1; saved = false;
  stage.dataset.playing = "true";
  $("shiftHud").hidden = false; $("shiftQueue").hidden = false;
  $("exitShift").hidden = false;
  stepShift(shift, 0); renderShift(true); updateCaption();
  view = 0; snap = true;
  frameShift();
  readingChanged();
});
$("exitShift").addEventListener("click", () => {
  shift = null; shiftPaused = false; stage.dataset.playing = "false"; stage.dataset.workflow = "idle";
  for (const id of ["shiftHud","shiftQueue","shiftActions","exitShift"]) $(id).hidden = true;
  $("paceField").hidden = false;
  run.textContent = "Start shift";
  status.textContent = "12 jobs. Goal: 1,800 points. Three strikes stop the line. Ship clean jobs unchecked for +50.";
  $("factoryPhase").textContent = "RUSH SHIFT";
  focusView(0, true); updateCaption(); updateStill(); run.focus({ preventScroll:true });
});
for (const [action, button] of Object.entries(actions)) button.addEventListener("click", () => act(action));
stage.addEventListener("keydown", e => {
  if (!shift || shift.status !== "playing" || e.ctrlKey || e.altKey || e.metaKey || e.target.closest("input,select,textarea")) return;
  if (e.repeat) {
    if (e.key === "Enter" && e.target.closest("#shiftActions")) e.preventDefault();
    return;
  }
  const action = {c:"check", g:"ship", x:"hold"}[e.key.toLowerCase()];
  if (action) { e.preventDefault(); act(action); }
});
function draw(time) {
  raf = 0;
  if (!visible || document.hidden) { lastTime = 0; return; }
  const elapsed = lastTime ? Math.min((time - lastTime) / 1000, .25) : 1 / 60;
  const dt = Math.min(elapsed, .05);
  lastTime = time;
  if (shift && !shiftPaused) { stepShift(shift, elapsed); renderShift(); }
  if (dirty) { dirty = false; updateChapter(); }
  stage.dataset.intro = "done";
  let settling = false;
  if (atlas) {
    try {
      settling = atlas.draw({ progress, immediate:paused || snap, hover:hovered, yaw,
        dragging:!!drag?.moved, dt, shift, reduced:paused });
    } catch (error) {
      console.warn("3D atlas rendering failed; showing the still view.", error);
      useStill(); return;
    }
    canvas.dataset.frames = String(++frameCount);
    for (const [key, value] of Object.entries(atlas.stats())) canvas.dataset[key] = String(value);
  }
  snap = false;
  if ((shift?.status === "playing" && !shiftPaused) || dirty || settling) schedule();
  else lastTime = 0;
}
function schedule() { if (!raf) raf = requestAnimationFrame(draw); }
function readingChanged() { dirty = true; schedule(); }
window.addEventListener("scroll", () => {
  if (manualReading && Math.round(getProgress()) !== viewAnchor) view = null;
  readingChanged();
}, { passive:true });
function manualScroll(e) {
  if (e.type !== "touchmove" || !drag?.moved) manualReading = true;
}
window.addEventListener("wheel", manualScroll, { passive:true });
window.addEventListener("touchmove", manualScroll, { passive:true });
window.addEventListener("keydown", e => {
  if (["PageDown","PageUp","Home","End","ArrowDown","ArrowUp"," "].includes(e.key)
      && !e.target.closest("button,input,select,textarea")) manualScroll(e);
});
window.addEventListener("resize", () => {
  const widthChanged = viewportWidth !== innerWidth;
  viewportWidth = innerWidth;
  if (shift && visible && widthChanged) frameShift();
  snap = true; readingChanged();
}, { passive:true });
function visibilityChanged() { lastTime = 0; if (visible && !document.hidden) readingChanged(); }
document.addEventListener("visibilitychange", visibilityChanged);
new ResizeObserver(() => { snap = true; readingChanged(); }).observe($("atlasViewport"));
new IntersectionObserver(entries => {
  visible = entries[0].isIntersecting; stage.dataset.inView = String(visible); visibilityChanged();
}, { threshold:0 }).observe(stage);

function setMotion(off) {
  paused = off;
  document.documentElement.dataset.motion = off || !atlas ? "off" : "on";
  document.body.dataset.motion = off || !atlas ? "off" : "on";
  $("motionToggle").textContent = off ? "Enable motion" : "Reduce motion";
  $("atlasMode").textContent = atlas ? (off ? "Still poses" : "Play the factory") : "Still view";
  updateCaption(); readingChanged();
}
$("motionToggle").addEventListener("click", () => setMotion(!paused));
reduce.addEventListener("change", e => setMotion(e.matches));
setMotion(paused);
function useStill() {
  atlas?.dispose(); atlas = null;
  stage.dataset.mode = "still";
  canvas.hidden = true; still.hidden = false;
  $("motionToggle").hidden = true; $("viewControls").hidden = true;
  $("atlasMode").textContent = "Still view";
  document.documentElement.dataset.motion = "off"; document.body.dataset.motion = "off";
  updateCaption(); updateStill(); schedule();
}
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); useStill(); });

// Anchors remain usable without JavaScript; keyboard navigation never waits for motion.
document.querySelectorAll('a[href^="#"]:not(.skip-link)').forEach(a => a.addEventListener("click", e => {
  const destination = document.querySelector(a.hash);
  if (!destination || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  view = null; snap = paused || e.detail === 0;
  history.pushState(null, "", a.hash);
  destination.scrollIntoView({ block:"start", behavior:snap ? "instant" : "smooth" });
  readingChanged();
}));
function inspect(shot, immediate = false) {
  if (shift) {
    if (shot === 2) act("check");
    if (shot === 3) act("ship");
    if (shot === 5) act("hold");
    return;
  }
  focusView(shot === 5 ? 3 : shot, immediate);
}
canvas.addEventListener("pointerdown", e => {
  if (!atlas || !e.isPrimary || e.button !== 0 || drag) return;
  drag = { id:e.pointerId, x:e.clientX, y:e.clientY, yaw, moved:false };
  suppressClick = false;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", e => {
  if (!atlas) return;
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 6 && e.pointerType === "touch") {
      canvas.releasePointerCapture(e.pointerId); drag = null; return;
    }
    if (Math.abs(dx) > 6) drag.moved = true;
    if (drag.moved) {
      yaw = clamp(drag.yaw + dx * .004, -.65, .65);
      canvas.classList.add("dragging");
      hovered = 0; schedule();
    }
    return;
  }
  if (e.pointerType === "touch") return;
  const shot = atlas.pick(e.clientX, e.clientY) || 0;
  canvas.dataset.hoverShot = String(shot);
  canvas.style.cursor = shot ? "pointer" : "grab";
  if (shot !== hovered) { hovered = shot; schedule(); }
}, { passive:true });
function endDrag(e) {
  if (!drag || drag.id !== e.pointerId) return;
  suppressClick = drag.moved;
  drag = null; canvas.classList.remove("dragging");
  if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  if (shift) run.focus({ preventScroll:true });
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("lostpointercapture", endDrag);
canvas.addEventListener("pointerleave", () => { if (!drag) { hovered = 0; canvas.dataset.hoverShot = "0"; schedule(); } });
canvas.addEventListener("click", e => {
  if (suppressClick) { suppressClick = false; return; }
  // Pointer play keeps letter shortcuts inside the factory, not the whole page.
  if (shift) run.focus({ preventScroll:true });
  const shot = atlas?.pick(e.clientX, e.clientY);
  if (shot) inspect(shot);
});
for (const [id, direction] of [["turnLeft",-1],["turnRight",1]]) {
  $(id).addEventListener("click", e => {
    yaw = clamp(yaw + direction * .22, -.65, .65);
    snap = paused || e.detail === 0; schedule();
  });
}
$("resetView").addEventListener("click", e => { yaw = 0; inspect(0, paused || e.detail === 0); });
window.addEventListener("popstate", () => { view = null; readingChanged(); });

async function boot() {
  if (!("WebGL2RenderingContext" in window)) return;
  try {
    const { createAtlas } = await import("./scene.js?v=rush-1");
    const context = canvas.getContext("webgl2", { alpha:true, antialias:true, powerPreference:"low-power" });
    if (!context) return;
    if (document.fonts) await document.fonts.ready;
    atlas = createAtlas(canvas);
    canvas.hidden = false; stage.dataset.mode = "3d";
    still.hidden = true; $("motionToggle").hidden = false; $("viewControls").hidden = false;
    snap = true; setMotion(paused);
  } catch (error) {
    console.warn("3D atlas unavailable; showing the still view.", error); useStill();
  }
}
boot();
readingChanged();
