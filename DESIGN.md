# The engineering atlas

## Direction

The portfolio is an editorial fieldbook with one original real-time miniature.
It shows an engineer's approach to moving work from source data into production.
The four stations represent the publicly described work at Li & Fung, Sun Hung
Kai Properties, Crewio and HKT. The miniature and R-021 are illustrations,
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
- One console stays with the model. Send a record, observe extraction and context,
  then approve or reject it. A missing-ID example stops until repaired or rejected.
- The next fault example conflicts with a Closed source record. Approval produces
  a visibly flagged output; rejection holds it. These are illustrative records.
- The source record moves along the same closed-door rail. The wings fully
  open before an approved record crosses; rejecting leaves the record Pending.
- No automatic application. The sample has no network write path.
- Meaningful station motion and on-demand rendering.
  No permanent rendering loop. The motion control and reduced motion use discrete still
  views and instant simulated state changes.
- WebGL failure, context loss and disabled scripts leave readable HTML and a
  still image. Links and chapter controls remain usable.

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
