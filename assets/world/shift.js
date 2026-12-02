export const SHIFT_SIZE = 12;
export const TARGET_SCORE = 1800;

export function createShift(relaxed = false, random = Math.random) {
  const tail = ["clean", "clean", "clean", "clean", "clean", "missing", "missing", "conflict", "conflict"];
  for (let i = tail.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [tail[i], tail[j]] = [tail[j], tail[i]];
  }
  const deck = ["clean", "conflict", "missing", ...tail].map((type, i) => ({
    id: i + 1, type, hint: i < 3 ? i > 0 : random() < (type === "clean" ? .2 : .8),
    checked: false, fixed: false, p: 0,
  }));
  return { deck, relaxed, jobs: [], next: 0, resolved: 0, delivered: 0, score: 0,
    streak: 0, strikes: 0, elapsed: 0, nextArrival: 0, checking: 0, jam: false,
    out: null, lastOutcome: "", status: "playing", version: 0,
    message: "First delivery: ship record 01 when it reaches the gate.", delta: "" };
}

export function recordLabel(job) {
  if (job.checked) return job.type === "conflict" ? "Conflict" : job.fixed ? "ID fixed" : "Clear";
  return job.hint ? "? Check me" : "Unverified";
}

function announce(shift, message) {
  shift.message = message;
  shift.version++;
}

function finish(shift) {
  if (shift.strikes >= 3 && !shift.out) {
    shift.status = "lost";
    announce(shift, "Line halted. Three strikes. Try a fresh shift.");
  } else if (shift.resolved === SHIFT_SIZE && !shift.out) {
    shift.status = shift.score >= TARGET_SCORE ? "won" : "missed";
    announce(shift, shift.status === "won" ? "Shift cleared. You kept the line moving." : "Target missed. Checks protect your streak; clean deliveries build it.");
  }
}

export function stepShift(shift, dt) {
  if (shift.status !== "playing") return;
  shift.elapsed += dt;
  if (shift.out) {
    shift.out.t = Math.min(1, shift.out.t + dt / .8);
    if (shift.out.t === 1) { shift.out = null; shift.version++; }
  }
  if (shift.checking > 0) {
    shift.checking = Math.max(0, shift.checking - dt);
    if (!shift.checking) {
      const job = shift.jobs[0];
      job.checked = true;
      job.fixed = job.type === "missing";
      shift.jam = false;
      announce(shift, `Record ${String(job.id).padStart(2, "0")}: ${job.type === "conflict" ? "conflict. Hold it at the gate." : job.fixed ? "ID repaired. Ready to ship." : "clear. Ready to ship."}`);
    }
  } else if (!shift.jam) {
    for (const [i, job] of shift.jobs.entries()) {
      const limit = i ? shift.jobs[i - 1].p - .24 : 1;
      const previous = job.p;
      job.p = Math.max(0, Math.min(limit, job.p + dt * .42));
      if (previous < 1 && job.p === 1) shift.version++;
    }
  }
  // The first two records teach the controls without queue pressure.
  const tutorial = shift.resolved < 2;
  const canArrive = (tutorial || shift.relaxed) ? !shift.jobs.length && !shift.out : shift.elapsed >= shift.nextArrival;
  if (shift.next < SHIFT_SIZE && canArrive) {
    const job = shift.deck[shift.next++];
    if (shift.jobs.length === 4) {
      shift.resolved++; shift.strikes++; shift.streak = 0; shift.delta = "OVERFLOW";
      announce(shift, "Queue overflow. One record lost. Clear the gate to make room.");
    } else {
      shift.jobs.push(job);
      shift.version++;
      if (job.id === 2) announce(shift, "A suspicious scan. Check it at Context before you decide.");
      if (job.id === 3) announce(shift, shift.relaxed ? "Your shift. Check uncertain records; ship clear ones; hold conflicts." : "Rush starts now. Checks take time. Keep the queue below five.");
    }
    shift.nextArrival = shift.elapsed + 3.2 - 1.4 * shift.next / SHIFT_SIZE;
  }
  finish(shift);
}

export function actOnShift(shift, action) {
  const job = shift.jobs[0];
  if (shift.status !== "playing" || !job || shift.checking || shift.out) return false;
  if (action === "check") {
    if (job.checked) return false;
    shift.checking = 1;
    announce(shift, shift.jam ? "Repairing the missing ID. The belt is held for one second." : "Checking the front record. The belt is held for one second.");
    return true;
  }
  if (job.p < 1 || !["ship", "hold"].includes(action)) return false;
  if (action === "ship" && job.type === "missing" && !job.fixed) {
    if (shift.jam) return false;
    shift.jam = true; shift.streak = 0; shift.delta = "JAM";
    announce(shift, "Gate jam! Missing ID. Tap Context to repair it, or hold the record.");
    return true;
  }
  shift.jobs.shift(); shift.resolved++; shift.jam = false;
  shift.out = { ...job, action, t: 0 };
  if (action === "ship" && job.type !== "conflict") {
    shift.streak++;
    const bonus = job.checked ? 0 : 50;
    const points = 100 * Math.min(4, shift.streak) + bonus;
    shift.score += points; shift.delivered++; shift.delta = `+${points}`;
    shift.lastOutcome = "good";
    announce(shift, `Clean delivery. +${points} points.${bonus ? " Includes +50 for shipping unchecked." : ""}${shift.streak >= 2 ? ` ${Math.min(4, shift.streak)} times streak.` : ""}`);
  } else if (action === "ship") {
    shift.strikes++; shift.streak = 0; shift.delta = "STRIKE"; shift.lastOutcome = "bad";
    announce(shift, "Conflict shipped. Strike added; streak lost. The output stays red.");
  } else if (job.type === "conflict") {
    shift.delta = "CAUGHT"; shift.lastOutcome = "hold";
    announce(shift, "Conflict caught. Your streak is safe.");
  } else {
    const penalty = Math.min(50, shift.score);
    shift.score -= penalty; shift.streak = 0; shift.delta = `−${penalty}`; shift.lastOutcome = "hold";
    announce(shift, `Useful record discarded. −${penalty} points; streak lost.`);
  }
  if (shift.resolved === 2) shift.nextArrival = shift.elapsed + .8;
  finish(shift);
  return true;
}
