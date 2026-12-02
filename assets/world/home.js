const $ = id => document.getElementById(id);
const stage = $("atlasStage"), canvas = $("atlasCanvas"), still = $("atlasStill");
const chapters = [...document.querySelectorAll("[data-scene]")];
const route = [...document.querySelectorAll("[data-shot]")];
const captions = [
  ["Overview", "four connected stations"],
  ["Documents", "unstructured records → extraction"],
  ["Context", "five sources → one customer view"],
  ["Approval", "propose → human decision"],
  ["Production", "rank → serve → use"],
];
const stillNames = ["atlas-still","atlas-documents","atlas-context","atlas-approval","atlas-production"];
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const mobile = matchMedia("(max-width: 900px)");
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const ease = n => n * n * (3 - 2 * n);
let atlas = null, visible = true, paused = reduce.matches;
let positions = { start: .02, archive: .10, context: .34, waiting: .66, end: .92 };
let record = positions.start, gate = 0, delivered = false;
let state = "idle", phase = null, raf = 0, progress = 0, active = -1, dirty = true;
let frameCount = 0;
let autoFollow = true, introStart = 0, hovered = 0;

function updateStill() {
  if (atlas || active < 0) return;
  const name = state === "reviewed" && active === 3 ? "atlas-approval-open"
    : state === "reviewed" && active === 4 ? "atlas-production-reviewed" : stillNames[active];
  still.src = "/assets/world/" + name + ".webp";
  still.alt = "Static model of " + captions[active][0].toLowerCase() + ": " + captions[active][1] + ".";
}

function getProgress() {
  const nav = document.querySelector(".nav").getBoundingClientRect().bottom;
  const stageRect = stage.getBoundingClientRect();
  if (mobile.matches && stage.dataset.mode === "3d" && stageRect.top > nav + 2) return 0;
  const top = mobile.matches && stage.dataset.mode === "3d"
    ? Math.min(innerHeight - 80, Math.max(nav, stageRect.bottom)) : nav;
  const available = Math.max(80,innerHeight-top);
  const ref = top + (mobile.matches ? Math.min(48,available*.15) : available*.40);
  const workflow = $("workflow").getBoundingClientRect();
  // The decision controls and the real gate must remain on the same shot.
  // This never changes or blocks the scroll position.
  if (workflow.bottom > top + 28 && workflow.top < innerHeight - 38) return 3;
  const rects = chapters.map(el=>el.getBoundingClientRect());
  let current = 0;
  while (current < rects.length-1 && rects[current+1].top <= ref) current++;
  if (current < rects.length-1) {
    const span = Math.min(available*.38, rects[current].height*.46);
    return current + clamp((ref + span - rects[current+1].top)/Math.max(1,span),0,1);
  }
  return rects.length - 1;
}

function updateChapter() {
  progress = getProgress();
  if (autoFollow && state === "idle") {
    const waypoints = [positions.start,positions.archive,positions.context,positions.waiting,positions.waiting];
    const p = paused ? Math.round(progress) : progress;
    const left = Math.floor(p), right = Math.min(4,left+1);
    record = waypoints[left] + (waypoints[right]-waypoints[left])*ease(p-left);
    if (progress >= 2.94) {
      record = positions.waiting;
      autoFollow = false;
      setState("waiting", "R-021 has reached the approval gate. Review the proposed change, or leave it Pending.");
    }
  }
  const shot = Math.round(progress);
  stage.dataset.progress = progress.toFixed(3);
  if (active === shot) return;
  active = shot;
  updateCaption();
  route.forEach((a, i) => {
    if (i === active) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  });
  updateStill();
}
function updateCaption() {
  if (active < 0) return;
  $("sceneName").textContent = captions[active][0];
  const receipt = state==="reviewed" ? "R-021 Reviewed"
    : state==="rejected" ? "R-021 Pending · rejected"
    : state==="waiting" && active>=3 ? "R-021 awaiting approval" : null;
  $("sceneDetail").textContent = "· " + (receipt || captions[active][1]);
}

function draw(time) {
  raf = 0;
  if (dirty) { dirty = false; updateChapter(); }
  if (phase) {
    const p = phase;
    const t = paused || !atlas ? 1 : clamp((time - p.start) / p.duration, 0, 1);
    record = p.fromRecord + (p.toRecord - p.fromRecord) * ease(t);
    gate = p.fromGate + (p.toGate - p.fromGate) * ease(t);
    if (t === 1) { phase = null; p.done(); }
  }
  let intro = 1;
  if (introStart && !paused && progress < .01) {
    intro = ease(clamp((time-introStart)/1650,0,1));
    if (intro >= 1) introStart = 0;
  } else introStart = 0;
  stage.dataset.intro = introStart ? "playing" : "done";
  if (atlas && visible && !document.hidden) {
    try {
      atlas.draw({ progress, record, gate, delivered, immediate: paused, intro, hover: hovered });
    } catch (error) {
      console.warn("3D atlas rendering failed; showing the still view.",error);
      useStill();
      return;
    }
    canvas.dataset.frames = String(++frameCount);
    const stats = atlas.stats();
    canvas.dataset.revision = stats.revision;
    canvas.dataset.drawCalls = String(stats.calls);
    canvas.dataset.triangles = String(stats.triangles);
    canvas.dataset.gateAngle = stats.gateAngle.toFixed(3);
    canvas.dataset.tokenX = stats.tokenX.toFixed(3);
    canvas.dataset.tokenZ = stats.tokenZ.toFixed(3);
    canvas.dataset.delivered = String(stats.delivered);
  }
  if (phase || dirty || introStart) schedule();
}
function schedule() {
  if (!raf) raf = requestAnimationFrame(draw);
}
function readingChanged() { dirty = true; schedule(); }
window.addEventListener("scroll", readingChanged, { passive: true });
window.addEventListener("resize", readingChanged, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) readingChanged(); });
new ResizeObserver(readingChanged).observe($("atlasViewport"));
new IntersectionObserver(entries => {
  visible = entries[0].isIntersecting;
  if (visible) readingChanged();
}, { threshold: 0 }).observe(stage);

const run = $("runDemo"), choices = $("demoChoices"), status = $("demoStatus");
const approve = $("approveDemo"), reject = $("rejectDemo");
const resultLink = document.createElement("a");
resultLink.href = "#step-03"; resultLink.className = "text-link";
resultLink.textContent = "Follow the result →"; resultLink.hidden = true;
$("workflow").append(resultLink);

function setState(next, message) {
  state = next;
  stage.dataset.workflow = next;
  status.textContent = message;
  choices.hidden = next !== "waiting";
  resultLink.hidden = next !== "reviewed";
  run.disabled = next === "delivering" || next === "returning";
  run.classList.toggle("secondary",next === "waiting" || next === "approaching");
  run.textContent = next === "waiting" || next === "approaching" ? "Cancel example"
    : next === "reviewed" || next === "rejected" ? "Run again" : "Run example";
  schedule();
  updateCaption();
  updateStill();
}
function keepReceiptVisible() {
  if (!mobile.matches) return;
  const card=$("workflow").getBoundingClientRect(), r=status.getBoundingClientRect();
  const top=stage.getBoundingClientRect().bottom;
  if (card.bottom > top && card.top < innerHeight && (r.top < top+8 || r.bottom > innerHeight-8)) {
    status.scrollIntoView({ block:"start", behavior:"instant" });
  }
}
function move(toRecord, toGate, duration, done) {
  if (paused || !atlas) {
    record = toRecord; gate = toGate; done(); schedule(); return;
  }
  phase = { fromRecord: record, toRecord, fromGate: gate, toGate, start: performance.now(), duration, done };
  schedule();
}
function start() {
  autoFollow = false;
  phase = null; record = positions.start; gate = 0; delivered = false;
  setState("approaching", "R-021 · Pending. Sending the proposed update to the gate…");
  move(positions.waiting, 0, 2150, () =>
    setState("waiting", "R-021 is held at the approval gate. Nothing has been applied."));
}
function reset() {
  autoFollow = false;
  phase = null; record = positions.start; gate = 0; delivered = false;
  setState("idle", "Example cancelled. R-021 stays Pending.");
}
run.hidden = false;
run.addEventListener("click", () => {
  if (state === "approaching" || state === "waiting") reset();
  else start();
});
approve.addEventListener("click", () => {
  if (state !== "waiting") return;
  setState("delivering", "Approved. The gate opens and the record moves to production.");
  // Open both wings completely before the physical record crosses the gate.
  move(positions.waiting, 1, 420, () => move(positions.end, 1, 1550, () => {
    delivered = true;
    setState("reviewed", "R-021 · Reviewed. The sample update has been applied.");
    keepReceiptVisible();
    run.focus({ preventScroll: true });
  }));
});
reject.addEventListener("click", () => {
  if (state !== "waiting") return;
  setState("returning", "Rejected. Returning R-021 without crossing the gate.");
  move(positions.context, 0, 1000, () => {
    delivered = false;
    setState("rejected", "R-021 · Pending. Nothing was applied.");
    keepReceiptVisible();
    run.focus({ preventScroll: true });
  });
});

function setMotion(off) {
  paused = off;
  document.documentElement.dataset.motion = off || !atlas ? "off" : "on";
  document.body.dataset.motion = off || !atlas ? "off" : "on";
  $("motionToggle").textContent = off ? "Resume motion" : "Pause motion";
  $("atlasMode").textContent = atlas ? (off ? "3D · still views" : "Interactive 3D") : "Still view";
  readingChanged();
}
$("motionToggle").addEventListener("click", () => setMotion(!paused));
reduce.addEventListener("change", e => setMotion(e.matches));
setMotion(paused);

function useStill() {
  if (atlas) {
    atlas.dispose();
    atlas = null;
  }
  stage.dataset.mode = "still";
  canvas.hidden = true; still.hidden = false;
  $("motionToggle").hidden = true;
  $("atlasMode").textContent = "Still view";
  document.documentElement.dataset.motion = "off";
  document.body.dataset.motion = "off";
  updateStill();
  schedule();
}
canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  useStill();
});
canvas.addEventListener("pointermove", e => {
  if (!atlas || e.pointerType === "touch") return;
  const shot = atlas.pick(e.clientX, e.clientY) || 0;
  canvas.style.cursor = shot ? "pointer" : "default";
  canvas.dataset.hoverShot=String(shot);
  if (shot !== hovered) { hovered = shot; schedule(); }
}, { passive: true });
canvas.addEventListener("pointerleave", () => { canvas.dataset.hoverShot="0"; if (hovered) { hovered=0; schedule(); } });
canvas.addEventListener("click", e => {
  const shot = atlas?.pick(e.clientX, e.clientY);
  if (shot && shot !== active) location.hash = route[shot].hash;
});

// Content and the simulation remain usable if WebGL, modules or the CDN fail.
// The Three.js build is vendored, so the normal path makes no CDN request.
async function boot() {
  if (!("WebGL2RenderingContext" in window)) return;
  try {
    const { createAtlas } = await import("./scene.js");
    const context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
    if (!context) return;
    if (document.fonts) await document.fonts.ready;
    atlas = createAtlas(canvas);
    positions = atlas.positions;
    record = state === "reviewed" ? positions.end : state === "waiting" ? positions.waiting
      : state === "rejected" ? positions.context : positions.start;
    gate = state === "reviewed" ? 1 : 0;
    canvas.hidden = false;
    stage.dataset.mode = "3d";
    updateChapter();
    const animateIntro = !paused && progress < .01;
    atlas.draw({ progress, record, gate, delivered, immediate: paused, intro: animateIntro ? 0 : 1 });
    if (animateIntro) introStart = performance.now();
    still.hidden = true;
    $("motionToggle").hidden = false;
    setMotion(paused);
  } catch (error) {
    console.warn("3D atlas unavailable; showing the still view.", error);
    useStill();
  }
}
boot();
readingChanged();
