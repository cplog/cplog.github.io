import assert from "node:assert/strict";
import { createShift, stepShift, actOnShift, TARGET_SCORE } from "../assets/world/shift.js";

function until(shift, condition) {
  for (let i = 0; i < 6000 && !condition(); i++) stepShift(shift, .05);
  assert(condition(), JSON.stringify(shift));
}
function atGate(shift) {
  until(shift, () => !!shift.jobs[0] && shift.jobs[0].p === 1 && !shift.out);
}

const perfect = createShift(true, () => .42);
stepShift(perfect, 0);
assert.equal(actOnShift(perfect, "ship"), false, "Cannot ship a record before it arrives");
let repaired = 0;
for (let i = 0; i < 12; i++) {
  atGate(perfect);
  const job = perfect.jobs[0];
  assert(actOnShift(perfect, "check"));
  assert.equal(actOnShift(perfect, "ship"), false, "Inspection cannot be bypassed mid-check");
  stepShift(perfect, .5);
  assert.equal(job.checked, false, "A check must cost time");
  until(perfect, () => job.checked);
  if (job.type === "missing") { assert(job.fixed); repaired++; }
  assert(actOnShift(perfect, job.type === "conflict" ? "hold" : "ship"));
  const points = perfect.score;
  assert.equal(actOnShift(perfect, "ship"), false, "Repeated presses cannot score twice");
  assert.equal(perfect.score, points);
}
until(perfect, () => perfect.status !== "playing");
assert.equal(perfect.status, "won");
assert.equal(perfect.score, 3000);
assert.equal(perfect.delivered, 9);
assert.equal(repaired, 3);
assert.equal(perfect.strikes, 0);

const jam = createShift(true, () => .42);
atGate(jam);actOnShift(jam, "ship");
assert.equal(jam.score, 150, "Unchecked clean work earns the visible +50 bonus");
atGate(jam);actOnShift(jam, "hold");
atGate(jam);actOnShift(jam, "ship");
assert(jam.jam);
assert.equal(jam.resolved, 2, "An ID fault cannot count as a delivery");
assert.equal(jam.streak, 0);
assert(actOnShift(jam, "check"));
until(jam, () => !jam.checking);
assert.equal(jam.jam, false);
assert(jam.jobs[0].fixed);
actOnShift(jam, "ship");
assert.equal(jam.resolved, 3);

const reckless = createShift(true, () => .42);
while (reckless.status === "playing") {
  atGate(reckless);
  const job = reckless.jobs[0];
  if (job.type === "missing") { actOnShift(reckless, "check"); until(reckless, () => !reckless.checking); }
  actOnShift(reckless, "ship");
  until(reckless, () => !reckless.out);
}
assert.equal(reckless.status, "lost");
assert.equal(reckless.strikes, 3);

const cautious = createShift(true, () => .42);
for (let i = 0; i < 12; i++) { atGate(cautious); actOnShift(cautious, "hold"); }
until(cautious, () => cautious.status !== "playing");
assert.equal(cautious.status, "missed", "Discarding every job cannot win");
assert(cautious.score < TARGET_SCORE);

const overflow = createShift(false, () => .42);
atGate(overflow);actOnShift(overflow, "ship");
atGate(overflow);actOnShift(overflow, "hold");
until(overflow, () => overflow.jobs.length === 4);
assert.equal(overflow.strikes, 0);
until(overflow, () => overflow.status === "lost");
assert.equal(overflow.strikes, 3);
assert.equal(overflow.jobs.length, 4, "The queue is bounded");
assert(createShift(true, () => 0).deck.slice(3).some(j => j.type === "clean" && j.hint));
assert(createShift(true, () => .99).deck.slice(3).some(j => j.type !== "clean" && !j.hint));
for (const dt of [.0167, .05, .25]) {
  const rush = createShift(false, () => .42);
  for (let n = 0; n < 10000 && rush.status === "playing"; n++) {
    stepShift(rush, dt);
    const job = rush.jobs[0];
    if (job && !rush.checking && !rush.out) {
      if (!job.checked) actOnShift(rush, "check");
      else if (job.p === 1) actOnShift(rush, job.type === "conflict" ? "hold" : "ship");
    }
  }
  assert.equal(rush.status, "won", `Rush must be winnable at a ${dt}s update interval`);
  assert(rush.elapsed < 40, "The introductory shift should stay short");
}
const outcomes = { check:[], hints:[], rush:[] };
for (let seed = 1; seed <= 40; seed++) {
  for (const strategy of Object.keys(outcomes)) {
    let randomState = seed;
    const random = () => ((randomState = (Math.imul(randomState,1664525)+1013904223)>>>0) / 4294967296);
    const shift = createShift(false, random);
    let nextAction = .25;
    for (let n = 0; n < 2400 && shift.status === "playing"; n++) {
      stepShift(shift, .05);
      const job = shift.jobs[0];
      if (!job || shift.checking || shift.out || shift.elapsed < nextAction) continue;
      const check = shift.jam || (!job.checked && (strategy === "check" || strategy === "hints" && job.hint));
      const action = check ? "check" : job.checked && job.type === "conflict" ? "hold" : "ship";
      if (actOnShift(shift,action)) nextAction = shift.elapsed + .25;
    }
    assert.notEqual(shift.status,"playing","Every strategy must reach an end state");
    outcomes[strategy].push(shift);
  }
}
assert(outcomes.check.every(s=>s.status==="won"&&s.score===3000));
assert(outcomes.hints.some(s=>s.score>3000),"Taking a calculated risk can beat the safe score");
assert(outcomes.hints.some(s=>s.strikes>0),"Hints must not guarantee correctness");
assert(outcomes.rush.some(s=>s.status==="lost"),"Blind shipping can halt the line");
console.log("BALANCE",Object.fromEntries(Object.entries(outcomes).map(([name,runs])=>[name,{wins:runs.filter(s=>s.status==="won").length,best:Math.max(...runs.map(s=>s.score)),mean:Math.round(runs.reduce((n,s)=>n+s.score,0)/runs.length)}])));
console.log("PASS Shift rules: full win, jam repair, double-action guard, risky hints, strikes, overflow and no reject-all win");
