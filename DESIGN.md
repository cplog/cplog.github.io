# The engineering atlas

## Direction

The portfolio is an editorial fieldbook with one original real-time miniature.
It shows an engineer's approach to moving work from source data into production.
The four stations represent the publicly described work at Li & Fung, Sun Hung
Kai Properties, Crewio and HKT. The miniature and its numbered jobs are illustrations,
not records from those firms.

- One physical world. Scroll moves a camera through it; a red rail joins the
  stations. The approval gate does not open without a visitor's decision.
- Keep text stable and readable. The scene is an enhancement, not the only
  navigation or evidence of the work.
- Keep the interface quiet: ink and paper, one strong rust signal, thin rules.
  The miniature uses a dark, matte studio background and warm ceramic materials.
- Use the same visual language on the homepage, writing and public tools.
  Preserve the functionality and independent design of the travel pages and
  embedded experiments.

## Tokens

`assets/site.css` is the shared source of truth.

| Token | Value | Use |
| --- | --- | --- |
| Canvas | `#f2efe6` | Main paper surface |
| Ink | `#212a23` | Text |
| Secondary ink | `#4c554b` | Reading copy |
| Muted ink | `#596357` | Supporting labels |
| Rule | `#cdd1c5` | Dividers |
| Rust | `#a33b26` | Primary action and the clear approval boundary |
| Dark | `#243128` | Atlas studio, section band, footer |
| Success in the model | Fern / green | Approved output, accompanied by text |
| Typeface | Manrope (variable) | Interface and display |
| Reading | Source Serif 4 / Georgia | Article prose |

## Motion contract

- One orthographic camera with equal X/Y/Z direction at rest. Native scroll
  pans and zooms between five framings without turning the world. Framing is
  interruptible and settles with exponential damping (14/s).
- Horizontal dragging turns the model within 0.65 radians. Turn buttons offer
  the same action without dragging. Vertical touch gestures scroll the page.
- Rush Shift gives the model a playable loop. Twelve jobs arrive, with up to four
  on the belt. The first two teach the controls without queue pressure. Later jobs
  arrive every 3.2 to 1.8 seconds; their order and imperfect scan hints vary.
- Tap Context or press C to check the front job. The check holds the belt for one
  second, reveals a conflict or repairs a missing ID. Tap the gate / G to ship,
  or X to hold. Native buttons offer the same actions. Letter shortcuts only run
  while focus is in the factory.
- Clean deliveries score 100 times the streak, capped at four, plus 50 if shipped
  without a check. That bonus gives faster, riskier decisions a higher score ceiling.
  Holding a conflict
  preserves the streak. Discarding useful work costs up to 50 points and resets
  it. A missed ID jams the gate; Context repairs it. Shipping a conflict or
  overflowing the four-job queue costs a strike. Three strikes halt the line.
- Clear all twelve jobs with at least 1,800 points to win. Best scores stay on
  this device, separately for rush and relaxed pace. Storage failure does not
  prevent play. No real system is connected.
- Active play uses a stable view of Context and Approval and expands the stage
  on phones. Back to story restores the editorial layout. The gate opens before
  shipped jobs cross; held jobs move into the tray beside the gate.
- Render on demand outside play. Pause, hidden tabs and an off-screen stage stop
  the game clock. Reduced motion uses discrete record positions. Relaxed pace
  waits for each decision and has no queue pressure; it is separate from motion.
- WebGL failure, context loss and disabled scripts leave readable HTML and a
  still image. Without WebGL the queue and controls play the same game. Without
  JavaScript the portfolio and all chapter links remain readable.

## Design and implementation references

- The Three.js graphics skills (camera direction, procedural geometry, lighting,
  temporal stability and visual validation), reviewed at repository commit
  `3bd9528cd38c957b213692e1919d8282f1af59be`. The scene uses original geometry and
  does not copy the example pack's assets or shaders.
- Scroll-driven storytelling and progressive diagram motion: the reference
  informs the choreography, not the artwork.
- Three.js r181, the version already used by this site; the browser build is
  vendored under its original MIT notice. Manrope is self-hosted under the OFL.

## Maintenance

- Keep the shared stylesheet link in new writing templates. The existing
  publisher regenerates post and listing markup; its local template must carry
  this link to prevent visual drift.
- Keep published URLs and legacy work-section anchors intact.
- `npm test` checks the browser experience, public pages and motion/fallback
  paths. `npm run preview` provides a loopback-only static server.
