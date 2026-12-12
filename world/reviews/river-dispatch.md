# Dasura 2047 · River Dispatch playtest

[Play Dasura 2047](https://davidsura.com/2047/) · [Controls and build instructions](../README.md)

The best first session runs from Ada’s bridge to Sol’s garden, then into the air for First class. The bridge teaches interaction, each landing changes the garden, and the short delivery gives a reason to learn how to brake. Pip’s sprint and Canyon run work better as repeat challenges.

![River Steps in the storm after opening Sol’s sculpture](evidence/sol-blossom-rain.jpg)

## What to add next

1. **A daily courier challenge.** Use one parcel and one wind pattern per day. Start the clock on pickup and stop it at docking. Offer a short, risky route under the trains and a longer route over the towers. Let the pilot race a ghost of their best flight that day. This was the flight tester’s strongest suggestion.
2. **A street-to-sky relay.** Let the player sprint to the depot, pilot a package to the opposite bank and meet the recipient on foot. Give each leg its own split and retry. This would connect the existing movement systems without asking someone to repeat a successful leg.
3. **An arrival step for abrupt sprint restarts.** The movement reviewer still saw a brisk rise on one right-angle restart. Check the pose at normal speed beside a filmed reference before adjusting the weight transfer again.

Before adding more effects, run a full six-job session on a midrange Android phone and an iPhone. Measure frame timing at the rail crossing and thermal slowdown during the storm. Confirm simultaneous joystick, camera and lift input and saving the Chicago print from mobile Safari.

## Who tested what

Three tester agents worked independently. Their play methods differed, so the observations below distinguish rendered sessions from simulations.

| Role | Play method | Main finding |
| --- | --- | --- |
| Movement | Browser play followed by repeated keyboard inputs, Rapier collision and measurements on the skinned Blender character | Reversals brought the knees together. Landings looked late and the first step sometimes stalled. |
| Missions | Title, map and guide inspection, then timed routes through the game modules with real collision and crew | A good sprint took almost as long to walk back to as it did to run. Some gates counted before the runner reached them. |
| Flight | Production flight controller, simulated steering, obstacles, camera projection and cargo tests | A fast pass sometimes counted as hovering. A late approach could leave the next gate behind and above the pilot. |

A separate browser pass completed all six missions, covered keyboard and touch flight, checked both moods, opened each exhibit, switched all four ride cameras and tested portrait and landscape framing. Art reviews separately considered the character, riverfront and vehicles.

## What changed

### Movement and camera

- **Turns.** Run forward, reverse at different points in a stride, then cut diagonally. Previously both legs could try to occupy the same space. The supporting foot now stays planted until weight transfers, and the recovering foot has room to pass. The worst sampled gap between knee joints across ten walking reversal phases at 60 Hz went from 0.91 cm to 14.6 cm. In the 1.5-second forward-to-back reproduction it went from 1.24 cm to 17.54 cm.
- **Stops.** Releasing sprint at 4.6 m/s took about 1.14 m to stop. It now takes about 0.87 m. Continuous forward travel measured 1.70 m/s walking and 4.60 m/s sprinting. Head speed ranged from 1.698 to 1.702 m/s during the steady walk. These are rig measurements. Natural appearance still needs visual judgment.
- **Steps.** In 15 approaches to the first terrace, 10 used to lose speed against a flat tread. All 15 now hold walking pace. A blocked takeoff once moved the ankle 41.1 cm between two frames. The same transition moved 1.78 cm after protecting the supporting foot. The first walking frame after landing moved the wrist 1.18 cm instead of 32.2 cm at 60 Hz.
- **Ground contact.** Walk off the third stair or jump under the west awning. The collision solver previously called the player grounded a few centimeters above the pavement. Visible shoe contact lagged by 21–28 frames at 60 Hz. The controller now checks the actual contact surface, then the interpolated shoe arrives one simulation tick later. The tester also checked small obstacles, wall scrapes, held keys, focus loss and interrupted input.
- **Rapid jumps.** A fresh tap in the last 150 ms of the fall can trigger the next jump after contact. The far side of the last landing gained 0.8 m of braking space. No gold target moved. Before the change, 16 of 126 slower sequences overshot the edge. Afterward, 225 of 225 runs at 0.78–0.90 s between taps finished the route across fixed and variable intervals.
- **Overruns.** In a browser replay, walking off the top put the lens inside the character and filled the view with the sculpture. The camera now clears the lip and eases vertically while preserving immediate horizontal tracking. Twelve walk-off checks across two aspect ratios, three frame rates and two speeds kept the player visible. A local cutaway reveals the body behind the last riser.

The garden also hid the player for 35 frames of a 60 Hz sideways walk. A camera cutaway now reveals the character through the sculpture without removing its collision. In 184 side approaches the tester found no hidden player. The original worst single-frame camera turn fell from 48.7° to 0.062°.

### A closer look at the walk

[Open the side view at quarter speed](https://davidsura.com/2047/character.html?motion=walk&view=side&focus=feet&rate=0.25&outfit=storm). The viewer runs the same character controller as the game. Pause with K and advance with →. Watch the instant one heel meets the pavement as the other toe leaves. Switch to Run and look for a short stretch when both feet are airborne.

![The motion studio reads heel and toe contact from both shoes](evidence/walk-footfall-storm.jpg)

The trace measures the lowest point on each modeled sole. Cadence uses elapsed simulation time. A typical steady walk read 131–132 steps per minute and a run read 200–203. These numbers describe this character at the game’s selected speeds.

| Reproduction | Before | After |
| --- | ---: | ---: |
| Gentle 0.45 m/s stick input, vertical pelvis travel per stride | 22.25 cm | 1.84 cm |
| Walking, peak knee bend during early loading | 50.5° | 22.6° |
| Walking, fastest forward ankle motion | 6.39 m/s | 5.32 m/s |
| Sprint, peak thigh drive in the direction of travel | 86° | 65.9° |
| Sprint restart into a 90° turn, single-frame sideways ankle shift | 33 mm | 3 mm |

The slow walk used to stretch a nearly full step over a long time and sink into the knee. Now the stride shortens with stick pressure. A supporting shoe stays in world space until lift, and the passing leg keeps clearance through a change of support. The movement reviewer found zero shoe intersections in 2,160 turns and restarts and zero shoe collisions in 243 stair takeoffs. The separate [shoe sweep](../art/analyze-shoes.ts) found zero overlaps across 2,520 scenarios and 336,000 frames.

### Missions and exploration

| Finding | Shipped response | Retest |
| --- | --- | --- |
| Pip’s 21.93 s race needed a 21.57 s return. Talking at the edge of the activation radius also saved up to 5.8 m. | Fixed start line, clock starts on movement, immediate retry, eight splits and a replay of the best run. | A 22.79 s record survived a slower 23.56 s run and reload. All eight gates required a real crossing. |
| Stopping up to 1.76 m before a gate could score it. | Check the swept line between the posts and allow a missed gate to be crossed again. | The runner can stop short, leave, return and score exactly once. |
| A reload could put the player below Sol’s checkpoint or facing away from Ada’s next relay. | Restore a safe standing position and heading. The map recommends a stop on the correct bank. | All 24 checkpoint starts passed. All 42 routes from seven stops to three hosts at either speed were traversable. |
| A marker or a passing robot could hide David. A delivery pad could put a drone through his head. | Offset prompts, protect the player silhouette and reserve clearance around working equipment. | The original pad jumps kept at least 1.55 m from the courier. |
| Completing a task did little to change the river. | Light Wabash, open 28 metal petals in four stages, hit all four centers for gold and unlock the 360-light skyline performance after all six jobs. | Twelve show replays preserved active races, cargo, interrupted transfers and the camera. |
| Four stations shared a three-item counter. | Count LaSalle alongside the three exhibits with quest markers. Put checkmarks on opened exhibits. | The guide advanced from zero to four and retained all checks after a browser reload at 320 × 568. |

**River Steps.** Replaying the same four jumps could score four centers at 30 Hz and two at 60 Hz. Landing and gate checks now run at each physics step. The same recording gets the same result at 15, 20, 30, 60, 90 and 120 Hz. Chevrons change color when the player has enough speed to jump. All 105 analog approaches in the 30–100% input sweep finished. An early jump that caught the lip could also stall and throw the player backward. The movement tester reran 462 cases, including 192 oblique corner approaches, without a hang or launch.

**Riverwalk passport.** The mission tester suggested giving visitors a reason to walk between exhibits. The guided route connects Chicago, LaSalle, Jackson and State–Lake. A full simulated walk took about 65 seconds excluding exhibit time. The browser retained the first two stamps on reload and unlocked both print variants after the fourth. A guide shortcut records a visit. A stamp requires opening the exhibit at the stand. Passing crew no longer steal the interaction key during the walk. A cab passenger now sees the first stop from the projected drop-off.

![Four stamps and the storm edition of the Chicago print](evidence/passport-night.jpg)

The new sprint uses a different start and scoring rule. Earlier times from the old rules are excluded from the best-run comparison. Existing job completions remain separate. Very long runs keep times and splits while omitting the bounded replay path.

### Flight

- **First flight.** Hold Q or Page Down to descend and Space or Page Up to climb. Shift boosts either direction. On a phone, hold the lower or upper chevron. The height panel repeats the keys in flight. Flight controls appear first in the guide while flying. A 390 × 844 browser test using the lower button descended from 36 m to 20 m in about 1.75 s.
- **Altitude.** R now goes straight to the marked level in a survey, delivery or Sky trial. All nine starting and target combinations passed. In the browser, the pilot collected seedlings at 58 m, descended to 45 m with Q, pressed R once and delivered at 82 m. The mission count advanced and the preset returned to free flight. Canyon run stays manual.
- **Survey.** A 14 m/s pass previously produced different results at different frame rates. Each capture now requires 0.65 s inside a 5 m radius at no more than 1.2 m/s. Braking guidance anticipates coasting. The test covered rates from 10 to 120 Hz.
- **Freight.** First class teaches docking, Power transfer adds mass, and The rooftop orchard adds crosswind. A winch and tray preserve one package through the handoff. A loaded pilot can return to the pickup without abandoning the payload. Tests included 24 outbound and return trips, 12 reloads and 48 interrupted transfers.
- **Pilot skill.** Sky trial has ten gates. Canyon run has twelve, starting 7 m above the river and climbing to 89 m. A missed climb now cues both the turn and the height correction. Both courses have separate medals, splits and saved best paths. In 24 delayed-steering runs, all flights finished. Six touch-style runs also finished. Browser runs used a mix of keyboard and on-screen controls.
- **Clearance.** Descending above the Jackson pickup once pushed the drone 2.87 m sideways. Resolving the floor first removed the shift. Both close-pier reproductions kept the aircraft in frame in 576 turns covering 51,840 frames. The wider junction sweep caught ten edge crops. The tester checked every rotor and shell vertex again in 18,240 original and 18,240 reduced-motion portrait frames. All stayed in view, with clear camera paths.

![Q held on the public site during a descent, with the train passing below](evidence/drone-descent.jpg)

### Control layout

On the public site, the optional Privacy button reached 16 pixels into Play on a 390 × 844 screen and 10 pixels into the joystick area in landscape. The studio now reserves its own footer space. A wider pass found that tablets scaled the joystick without moving the map. The two now share a baseline. The compact flight hint fits between the weather and audio controls, and compass bearings spell out East and West to distinguish them from the E and W keys.

The retest used the production styles and a local copy of the optional button with analytics disabled. At 52 sizes, from 320 × 568 and 568 × 320 through tablet and desktop, the visible action buttons and joystick had no overlapping hit boxes in the walking, free-flight and survey cases. The studio check covered 21 sizes. The first-visit consent notice is a separate panel. These checks cover layout only.

For a quick regression check, enter the game, press F and start a survey. Rotate the screen, hold the down arrow on the touch panel and open the map. The altitude, active target and flight controls should remain visible. In landscape on a short phone, open **Field guide → River map**. In [Motion Studio](https://davidsura.com/2047/character.html), tap Play and Step with the optional Privacy control present.

### Visual and sound review

- The front fleece patch is visible in the character viewer. Back-facing gameplay and the entry illustration leave the back clear. The storm shell uses a white chest mark. The avatar is an artist-built likeness.
- The traffic review caught wheels and glazing that changed abruptly with distance. The lower-detail Semi, Cybercab and pickup now carry their wheel positions, windows and main body contours into the next distance range. Water taxis have cabin depth, wakes and clearer silhouettes.
- In the storm, trains show connected cars, line-colored lights and fast light streaks. River reflections update separately from the main frame. Street sounds, passing vehicles, foot contacts, takeoff, landing and mission cues have separate triggers. Music is optional and independent of ambient sound.
- Rotating a frozen finale from landscape to portrait used to lose 212 lights. All 360 now fit across the 11 tested sizes. A pilot and suspended load are hidden from the reward view if they block it and restored afterward.

<details>
<summary>See the skyline reward after six missions</summary>

![The River Lights display over the pink train and clock tower](evidence/river-lights-2047.jpg)

</details>

## Performance and evidence

The scene measurement estimates visible geometry for a 390 × 844 low-detail view. It excludes the player, UI, reflection and sky. Counts below compare the same sampled camera positions before and after culling and traffic changes. They do not measure device frame rate.

| View | Color draw calls | Color triangles | Depth triangles |
| --- | ---: | ---: | ---: |
| Riverwalk | 227 → 192 | 426,896 → 277,062 | 138,104 → 124,008 |
| Road | 262 → 255 | 408,150 → 341,938 | 116,240 → 108,488 |
| Above the river | 175 → 143 | 340,794 → 249,698 | 95,672 → 92,216 |

The Blender models total 8,714,272 raw bytes or 4,354,640 bytes as gzip. The site retains the originals as a fallback. Music and trucking video are separate from this figure.

**Verification.** The final TypeScript build and all 232 tests passed. The [entry test](../tests/entry.test.ts) also checks that sharing the root uses the game cover while the portfolio keeps its own. The walking and running measurements were byte-identical before and after isolating shoe clearance and sharing the sightline material guard. The release suite includes [the studio](../tests/studio.test.ts), [passport progress](../tests/passport.test.ts), [contact and camera](../tests/transition-contact.test.ts), [jump behavior](../tests/jump.test.ts), [world contact](../tests/world.test.ts), [end-to-end routes](../tests/playtest.test.ts), [flight](../tests/survey-flight.test.ts), [races](../tests/sky-trial.test.ts), [dispatch](../tests/dispatch.test.ts), [station progress](../tests/discovery-video.test.ts) and [city interactions](../tests/river-life.test.ts). The larger sweeps above were additional exploratory runs. See the [build instructions](../README.md) to rerun the persistent checks.

**Limits.** A desktop browser with a phone viewport exercises layout and pointer handling. Physical iOS and Android multitouch, heat over a long session, cellular loading and battery use remain unmeasured. The skyline is stylized and the outer blocks repeat. The experience is a bounded simulation.

## Review trail

Three independent design reviews looked at the person, outside environment and vehicles. The main revisions were the hand, shoe and walking pass (`db39a53`), hair and lighting (`cdfa01c`), vehicle detail at distance (`6614682`), the garden camera (`a019328`), scoring and failed jumps (`7b19ee6`, `f6ff709`), station rewards (`289d597`), the studio (`f9392b3`, `f7c57a7`), the altitude preset (`cd17987`) and cleanup (`3350753`). Follow-up layout work and the homepage preview are in `92fce99` and `77fe59a`.

## Design references

The skyline uses the clock tower of the [Wrigley Building](https://www.architecture.org/online-resources/buildings-of-chicago/wrigley-building), the crown of [Tribune Tower](https://www.architecture.org/online-resources/buildings-of-chicago/tribune-tower/), the bracing of [875 North Michigan](https://www.architecture.org/online-resources/buildings-of-chicago/875-n-michigan-ave/) and the radial decks of [Marina City](https://www.architecture.org/online-resources/buildings-of-chicago/marina-city) as visual references. The imagined north bank borrows from the [Riverwalk’s varied public spaces](https://chicago.gov/city/en/sites/chicagoriverwalk/home/site-history.html).

[Epic’s guide to pose warping](https://dev.epicgames.com/documentation/en-us/unreal-engine/pose-warping-in-unreal-engine) informed the separation of movement direction from foot placement. [This explanation of jump buffering](https://oryn.dev/blog/how-to-make-a-platformer) informed early-tap handling. The local controller uses Three.js, Rapier and a custom skinned rig. The timing and camera measurements above come from this project.

The [normal gait phase guide](https://now.aapmr.org/biomechanics-normal-gait/) and Fukuchi and colleagues’ open [walking](https://pmc.ncbi.nlm.nih.gov/articles/PMC5922232/) and [running](https://pubmed.ncbi.nlm.nih.gov/28503379/) research informed the speed and stance checks. The game uses its own procedural curves. The measurements above come from the exported Blender mesh and controller.
