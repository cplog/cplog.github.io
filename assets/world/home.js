const $ = id => document.getElementById(id);
const stage = $("atlasStage"), canvas = $("atlasCanvas"), still = $("atlasStill");
const chapters = [...document.querySelectorAll("[data-scene]")];
const route = [...document.querySelectorAll("[data-shot]")];
const captions = [
  ["Overview", "four connected stations"],
  ["Documents", "extract the source"],
  ["Context", "connect the evidence"],
  ["Approval", "your decision"],
  ["Production", "see the result"],
];
const stillNames = ["atlas-still","atlas-documents","atlas-context","atlas-approval","atlas-production"];
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const mobile = matchMedia("(max-width: 900px)");
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const ease = n => n * n * (3 - 2 * n);
const run = $("runDemo"), choices = $("demoChoices"), status = $("demoStatus");
const approve = $("approveDemo"), reject = $("rejectDemo");
const messy = $("messyDemo"), fix = $("fixDemo");
let atlas = null, visible = true, paused = reduce.matches;
let positions = { start:.02, archive:.10, context:.34, waiting:.66, end:.92 };
let record = positions.start, gate = 0, delivered = false;
let state = "idle", phase = null, raf = 0, progress = 0, active = -1, dirty = true;
let frameCount = 0, hovered = 0, view = null, yaw = 0, snap = true;
let activity = 0, activityProgress = 0, drag = null, suppressClick = false;
let lastTime = 0, inactiveSince = 0, viewAnchor = 0, manualReading = false;
let followLine = false;
let missingId = false, conflicting = false, nextFault = "missing";

function updateStill() {
  if (atlas || active < 0) return;
  const name = state === "reviewed" && active === 3 ? "atlas-approval-open"
    : state === "reviewed" && active === 4 ? conflicting ? "atlas-production-flagged" : "atlas-production-reviewed" : stillNames[active];
  still.src = "/assets/world/" + name + ".webp";
  still.alt = "Static model of " + captions[active][0].toLowerCase() + ": " + captions[active][1] + ".";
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
  $("sceneName").textContent = captions[active][0];
  const receipt = state === "reviewed" ? conflicting ? "R-021 flagged" : "R-021 Reviewed"
    : state === "rejected" ? "R-021 Pending · rejected"
    : state === "blocked" ? "R-021 needs a customer ID"
    : state === "waiting" ? "R-021 awaiting approval" : captions[active][1];
  $("sceneDetail").textContent = "· " + receipt;
}
function focusView(shot, immediate = false) {
  view = shot;
  viewAnchor = Math.round(getProgress());
  manualReading = false;
  snap = immediate;
  readingChanged();
}
function draw(time) {
  raf = 0;
  if (!visible || document.hidden) { lastTime = 0; return; }
  const dt = lastTime ? Math.min((time - lastTime) / 1000, .05) : 1 / 60;
  lastTime = time;
  if (phase) {
    const p = phase;
    const t = paused || !atlas ? 1 : clamp((time - p.start) / p.duration, 0, 1);
    record = p.fromRecord + (p.toRecord - p.fromRecord) * (p.linear ? t : ease(t));
    gate = p.fromGate + (p.toGate - p.fromGate) * ease(t);
    activity = p.activity;
    activityProgress = t;
    if (p.views && followLine) { view = p.views[0] + (p.views[1]-p.views[0])*t; dirty = true; }
    if (t === 1) { phase = null; p.done(); }
  }
  if (dirty) { dirty = false; updateChapter(); }
  stage.dataset.intro = "done";
  let settling = false;
  if (atlas) {
    try {
      settling = atlas.draw({
        progress, record, gate, delivered, immediate: paused || snap,
        hover: hovered, yaw, dragging: !!drag?.moved, dt, activity, activityProgress,
        blocked:state === "blocked", flagged:conflicting,
      });
    } catch (error) {
      console.warn("3D atlas rendering failed; showing the still view.", error);
      useStill(); return;
    }
    canvas.dataset.frames = String(++frameCount);
    const stats = atlas.stats();
    for (const [key, value] of Object.entries(stats)) canvas.dataset[key] = String(value);
  }
  snap = false;
  if (phase || dirty || settling) schedule();
  else lastTime = 0;
}
function schedule() { if (!raf) raf = requestAnimationFrame(draw); }
function readingChanged() { dirty = true; schedule(); }
window.addEventListener("scroll", () => {
  if (manualReading && Math.round(getProgress()) !== viewAnchor) view = null;
  readingChanged();
}, { passive:true });
function manualScroll(e) {
  if (!canvas.contains(e.target) || (e.type === "touchmove" && !drag?.moved)) { followLine = false; manualReading = true; }
}
window.addEventListener("wheel", manualScroll, { passive:true });
window.addEventListener("touchmove", manualScroll, { passive:true });
window.addEventListener("keydown", e => {
  if (["PageDown","PageUp","Home","End","ArrowDown","ArrowUp"," "].includes(e.key)
      && !e.target.closest("button,input,select,textarea")) manualScroll(e);
});
window.addEventListener("resize", () => { snap = true; readingChanged(); }, { passive:true });
function visibilityChanged() {
  if (!visible || document.hidden) {
    if (!inactiveSince) inactiveSince = performance.now();
  } else {
    if (phase && inactiveSince) phase.start += performance.now() - inactiveSince;
    inactiveSince = 0; readingChanged();
  }
}
document.addEventListener("visibilitychange", visibilityChanged);
new ResizeObserver(() => { snap = true; readingChanged(); }).observe($("atlasViewport"));
new IntersectionObserver(entries => {
  visible = entries[0].isIntersecting;
  visibilityChanged();
}, { threshold:0 }).observe(stage);

function setState(next, message, label = "") {
  const focused = document.activeElement;
  state = next;
  stage.dataset.workflow = next;
  status.textContent = message;
  $("factoryPhase").textContent = label || ({
    idle:"READY", waiting:"YOUR CALL", blocked:"MISSING ID", delivering:"APPROVED", returning:"RETURNING",
    reviewed:"DELIVERED", rejected:"PENDING",
  }[next] || "RUNNING");
  choices.hidden = next !== "waiting" && next !== "blocked";
  approve.hidden = next !== "waiting";
  fix.hidden = next !== "blocked";
  run.disabled = false;
  const running = ["approaching","waiting","blocked","delivering","returning"].includes(next);
  messy.hidden = running;
  run.classList.toggle("secondary", running);
  run.textContent = running ? "Stop" : next === "reviewed" || next === "rejected" ? "Send another →" : "Send a record →";
  messy.textContent = nextFault === "missing" ? "Try missing ID" : "Try a conflict";
  if (focused?.closest("[hidden]")) run.focus({ preventScroll:true });
  schedule(); updateCaption(); updateStill();
}
function move(toRecord, toGate, duration, done, machine = 0, linear = false, views = null) {
  activity = machine; activityProgress = 0;
  if (paused || !atlas) {
    record = toRecord; gate = toGate; activityProgress = 1;
    if (views && followLine) focusView(views[1], true);
    done(); schedule(); return;
  }
  phase = {
    fromRecord:record, toRecord, fromGate:gate, toGate, start:performance.now(),
    duration, done, activity:machine, linear, views,
  };
  schedule();
}
function takeToGate() {
  if (followLine) focusView(2);
  setState("approaching", conflicting ? "Conflict found: CRM says Closed. Taking the proposal to your gate." : "Evidence attached. Taking the proposed update to your gate.", "PROPOSE");
  move(positions.waiting, 0, 1100, () => {
    activity = 0;
    setState("waiting", conflicting ? "CRM: Closed. Proposal: mark Reviewed. Would you let this through?" : "R-021 · Pending → Reviewed. Approve the change, or send it back.");
  }, 0, true, [2,3]);
}
function start(fault = "") {
  missingId = fault === "missing"; conflicting = fault === "conflict";
  phase = null; record = positions.start; gate = 0; delivered = false;
  followLine = true;
  if (mobile.matches) stage.scrollIntoView({ block:"start", behavior:paused ? "instant" : "smooth" });
  focusView(1);
  setState("approaching", "R-021 enters the scanner. Turning the document into fields.", "EXTRACT");
  move(positions.archive, 0, 500, () => {
    move(positions.archive, 0, 750, () => {
      setState("approaching", "Matching the extracted fields against five sources.", "CONNECT");
      move(positions.context, 0, 1000, () => {
        move(positions.context, 0, 850, () => {
          if (missingId) {
            activity = 0;
            setState("blocked", "Customer ID missing. Add the sample ID to continue, or reject.");
          } else takeToGate();
        }, 2);
      }, 0, true, [1,2]);
    }, 1);
  }, 0, true);
}
function reset() {
  followLine = false;
  phase = null; activity = 0; activityProgress = 0;
  // Cancelling returns the illustrative record to the input, never to production.
  record = positions.start; gate = 0; delivered = false;
  focusView(0);
  setState("idle", "Example stopped. R-021 stays Pending. Send it again when you are ready.");
}
run.hidden = false; messy.hidden = false;
run.addEventListener("click", () => {
  if (["approaching","waiting","blocked","delivering","returning"].includes(state)) reset();
  else start();
});
messy.addEventListener("click", () => {
  const fault = nextFault;
  nextFault = fault === "missing" ? "conflict" : "missing";
  start(fault);
});
fix.addEventListener("click", () => {
  if (state !== "blocked") return;
  missingId = false;
  setState("approaching", "Sample ID C-104 added. Connecting the evidence.", "REPAIR");
  move(positions.context, 0, 650, takeToGate, 2);
});
approve.addEventListener("click", () => {
  if (state !== "waiting") return;
  followLine = true;
  focusView(3);
  setState("delivering", "Approved. Watch the gate open before the record crosses.");
  move(positions.waiting, 1, 360, () => {
    move(positions.end, 1, 1250, () => {
      if (followLine) focusView(4);
      move(positions.end, 1, 650, () => {
        delivered = true;
        setState("reviewed", conflicting ? "Conflict shipped. The output stays red: a Closed record passed the gate." : "R-021 · Reviewed. The sample update reached production.", conflicting ? "FLAGGED" : "");
        run.focus({ preventScroll:true });
      }, 4);
    }, 0, true, [3,4]);
  });
});
reject.addEventListener("click", () => {
  if (state !== "waiting" && state !== "blocked") return;
  followLine = true;
  focusView(state === "blocked" ? 2 : 3);
  setState("returning", "Rejected. The gate stays closed. Returning the record to context.");
  move(positions.context, 0, 1000, () => {
    if (followLine) focusView(2);
    delivered = false;
    setState("rejected", conflicting ? "Good catch. The Closed record was held. Nothing was applied." : "R-021 · Pending. Nothing was applied. Try a different decision.");
    run.focus({ preventScroll:true });
  }, 0, true, [progress,2]);
});

function setMotion(off) {
  paused = off;
  document.documentElement.dataset.motion = off || !atlas ? "off" : "on";
  document.body.dataset.motion = off || !atlas ? "off" : "on";
  $("motionToggle").textContent = off ? "Enable motion" : "Reduce motion";
  $("atlasMode").textContent = atlas ? (off ? "Still poses" : "Play the factory") : "Still view";
  readingChanged();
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
  updateStill(); schedule();
}
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); useStill(); });

// Anchors remain usable without JavaScript; keyboard navigation never waits for motion.
document.querySelectorAll('a[href^="#"]:not(.skip-link)').forEach(a => a.addEventListener("click", e => {
  const destination = document.querySelector(a.hash);
  if (!destination || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  followLine = false; view = null; snap = paused || e.detail === 0;
  history.pushState(null, "", a.hash);
  destination.scrollIntoView({ block:"start", behavior:snap ? "instant" : "smooth" });
  readingChanged();
}));
function inspect(shot, immediate = false) {
  followLine = false;
  focusView(shot, immediate);
  if (!phase && state === "idle") {
    setState("idle", ["Send R-021 through the factory. You control the approval gate.",
      "The scanner extracts fields. Send a record to watch it work.",
      "Five sources feed one context hub. Send a record to connect them.",
      "The gate only opens on your approval. Send a record to try it.",
      "Reviewed records reach the output. Send a record to run the whole line."][shot]);
  }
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
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("lostpointercapture", endDrag);
canvas.addEventListener("pointerleave", () => { if (!drag) { hovered = 0; canvas.dataset.hoverShot = "0"; schedule(); } });
canvas.addEventListener("click", e => {
  if (suppressClick) { suppressClick = false; return; }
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
window.addEventListener("popstate", () => { followLine = false; view = null; readingChanged(); });

async function boot() {
  if (!("WebGL2RenderingContext" in window)) return;
  try {
    const { createAtlas } = await import("./scene.js");
    const context = canvas.getContext("webgl2", { alpha:true, antialias:true, powerPreference:"low-power" });
    if (!context) return;
    if (document.fonts) await document.fonts.ready;
    atlas = createAtlas(canvas); positions = atlas.positions;
    record = state === "reviewed" ? positions.end : state === "waiting" ? positions.waiting
      : state === "rejected" ? positions.context : positions.start;
    gate = state === "reviewed" ? 1 : 0;
    canvas.hidden = false; stage.dataset.mode = "3d";
    still.hidden = true; $("motionToggle").hidden = false; $("viewControls").hidden = false;
    snap = true; setMotion(paused);
  } catch (error) {
    console.warn("3D atlas unavailable; showing the still view.", error); useStill();
  }
}
boot();
readingChanged();
