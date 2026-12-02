# Factory interaction review

## Rush Shift follow-up

The user found the single-record demonstration insufficiently playful and chose
"run the factory: route jobs, fix faults, build a score." Opus High challenged the
initial idea of adding points to the same flow: a quiz with a score is still a
quiz. The revised loop has concurrent jobs, imperfect hints, optional inspections
that cost time, a bounded queue, repairable jams, a target, strikes and replay.

| Before | After | Why |
| --- | --- | --- |
| Watch one sample record travel | Manage up to four records on the belt | Create competing demands |
| The prompt reveals the answer | Optional one-second checks reveal imperfect scan hints | Make checking a decision |
| Rejecting everything has no cost | Useful rejects lose points and break the streak | Remove the always-safe strategy |
| Clicking machines only changes the view | Context checks or repairs; the gate ships the front job | Make the model an input surface |
| Replay repeats one demonstration | A 12-job shift, shuffled tail, 1,800-point goal and device best | Give the next attempt a purpose |

The pure shift rules serve the 3D view and no-WebGL queue. Native buttons and
scoped C/G/X shortcuts use the same actions as model picking. Relaxed pace removes
queue pressure; reduced motion changes only the rendering. Score announcements
use one polite status region, not a live announcement on every frame.

The implementation review found that checking every job had too little cost.
Unchecked clean shipments now earn a visible +50 bonus. Seeded strategy checks
compare safe inspection, following hints and blind shipping, with reaction time.
The safe route can clear the shift; taking risks can beat its score and can also
cause strikes. Ship and Hold have equal weight. The Hold tray is clickable, model
clicks retain keyboard control, and still mode names its actual console controls.

The earlier review below records the camera and layout work retained by the game.

The current site is plain HTML/CSS with a self-hosted Three.js model. Its existing
ease-out token is cubic-bezier(0.23, 1, 0.32, 1). The opportunity pass below was
read-only; implementation uses the requested Emil and isometric guidance.

## Opportunities

| # | Location | Today | Purpose | Frequency | Suggested motion |
| --- | --- | --- | --- | --- | --- |
| 1 | assets/world/home.js, station navigation | Hash changes cut directly between camera poses | Preventing a jarring change | Occasional | Keep the camera axes fixed; retarget the current framing with exponential damping 14/s (95% settled in 214ms). Native smooth pointer scrolling; immediate keyboard and reduced-motion navigation. |
| 2 | index.html, approval controls | Controls and result occupy separate columns and can be off screen | Spatial consistency | Occasional | Put the console under the scene; reserve its height. Fade choices in at 160ms cubic-bezier(0.23,1,0.32,1), with no moving reading text. |
| 3 | assets/world/home.js, run example | One record passes through largely inactive machines | Explanation | Rare/first visit | A 750ms scanner stroke, 850ms context convergence and 650ms output rise. Rail movement is linear; machinery uses smoothstep. User approval is mandatory. Reduced motion applies the result immediately. |
| 4 | assets/world/scene.js, model | The model only navigates | Feedback and spatial consistency | Occasional | Drag horizontally with 1:1 response, max 0.65 radians either side. Button rotation settles using the same damping; keyboard rotation is immediate. Touch keeps vertical page scrolling. |
| 5 | assets/home.css, buttons | Buttons lack physical press feedback | Feedback | Tens per visit | scale(0.97), 140ms cubic-bezier(0.23,1,0.32,1). No scale under reduced motion. Hover stays colour-only. |

All five pass frequency, purpose, speed and function: controls respond within
the UI budget; only the explanatory machine sequence takes longer. No motion
delays input. The console remains readable while the model moves.

## Rejected candidates

- Article and career text reveals: function gate; people need to read this text.
- Automatic endless conveyor: function gate; motion would compete with the story.
- Bouncing navigation links: frequency gate; these are repeated navigation.
- Whole-page zoom transitions: purpose gate; no screen is opening or closing.
- Liquid glass and shockwave effects: function gate; they obscure the model and
  have no role in the factory.

## Before and after

| Before | After | Why |
| --- | --- | --- |
| Five unrelated perspective directions | One orthographic direction and continuous pan/zoom | Preserve spatial orientation |
| Instant anchor/camera jumps | Smooth pointer navigation; immediate keyboard navigation | Avoid a hard cut without slowing keyboard use |
| Approval is far below the first view | Console beside the model from the first view | Make play discoverable |
| Machine activity follows page scroll | Machine activity follows the record | Show cause and effect |
| Active phase hides the meaning of a click | Visible phase, interruption and replay | Make actions predictable |

## Kubai review

| Where | Before | Change | Tip | Size |
| --- | --- | --- | --- | --- |
| Camera and station links | Abrupt jumps | Continuous framing, same axes | [011 Easing](https://vibedesign.tips/011-easing-curves/) | M |
| Factory controls | Detached action and result | Stable console alongside the model | [015 Continuity](https://vibedesign.tips/015-ui-continuity/) | M |
| Run and approval choices | Action only appears deep in the story | Visible native action buttons | [020 Choice controls](https://vibedesign.tips/020-choice-controls/) | S |

Existing text hierarchy, inline status, palette, no-JS content and separate
writing pages are sound. Factory mechanics are outside the Kubai catalog.

## Verdict

The largest gain is keeping the factory, its controls and its feedback together.
The portfolio needs a short causal interaction, not more decorative animation.
Two fault paths give the replay different outcomes: a missing ID stops the line
until repaired or rejected; a source conflict can be held or shipped with a red
flag. Repair never skips human approval.
The read-only findings are handed to the Emil/isometric implementation in this
change; no extra animation library or standalone game is needed.

## Independent review

Opus High reviewed the code and five rendered views. Its camera-follow, focus,
off-screen timing, wheel-handoff and small-screen hint findings were corrected.
Browser tests cover those interactions; still screenshots do not prove motion
quality. Physical Safari/iOS and low-end Android hardware remain untested.
