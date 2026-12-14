# Dasura 2047 · Four Star Circuit

[Play on davidsura.com](https://davidsura.com/2047/) · [Circuit playtests](reviews/four-star-circuit.md) · [River Dispatch playtests](reviews/river-dispatch.md) · [Portfolio](https://davidsura.com/portfolio.html)

Explore a future Chicago in golden light or a storm. Race a Tesla Roadster down Lake Street, conduct a pipe organ with your feet, fly through the observation wheel at Pier 47 or bring the north line back online by car and drone.

## First play

Open **Missions → Four Star Circuit** and pick a host. Walk up and press **E** or tap **Talk**. For a road trip, open **Map → Drive there**, choose a pin and follow the turns. Park near the pin and finish the trip on foot. You can ask each host for a tip and try **Street** or **Pro** from the start.

| Meet | What to do | What to try next |
| --- | --- | --- |
| Rafa at Fulton Motor Works | Chase his orange ghost through 12 gates. Brake before the two right turns and stop inside the last box. | Beat his time for Lagoon pearl. |
| Lyra at Echo Pavilion | Watch the arrows or listen to the pipes, then step out three phrases on the record. | Cut diagonally between pads to save time. |
| Jun at Pier 47 | Change altitude, wait for moving openings, then hover over the last pad. | Pick **Bonus · Fly the wheel**. Line up at 45 m and fly through on green without boosting for Carousel pink. |
| Beck at Burnham Field | Drive an inverter across the river, stop for the drone pickup and fly it past the turbines. | Retry just the flight from the saved handoff. |

A win in either class earns a star and paint. Four stars unlock Polar white and the skyline show. Choose the paint on the mission board. Best times, the selected finish and Beck's transfer are saved in this browser when storage is available.

**Missions → River dispatch** still has six jobs, including Ada's meeting at Wabash Bridge, the River Steps and three freight deliveries. The four exhibit visits are separate. Chicago has the drone, Jackson has DasuraGo and its video, LaSalle introduces David and State–Lake has the research lab.

| Action | Desktop | Phone |
| --- | --- | --- |
| Move and look | WASD or arrow keys, drag the scene | Left stick, drag the scene |
| Run, jump, talk | Hold Shift, press Space, press E | Toggle Run, tap the jump arrow or the action prompt |
| Board, map, field guide | M, G, Escape | Mission card, minimap, menu |
| Call or park the Roadster | R on foot or in free drive | Drive or Park |
| Accelerate, reverse, steer | W, S, A and D | Hold Go or Rev, steer with the stick |
| Brake, boost, switch driving view | Space, Shift, E | Brake, Boost, Hood or Chase |
| Pause, rewind to a gate | M, Backspace | Pause, Rewind |
| Start or end flight | F | Drone icon |
| Call Jun in free flight | E | Call Jun |
| Climb, descend, hover | Hold Space or Page Up to rise. Hold Q or Page Down to descend. Release to hover. | Hold ↑ or ↓. Release to hover. |
| Fly faster, face an objective | Hold Shift, press E | Toggle Boost, tap Face |
| Set flight height | R selects the target altitude. In free flight it cycles 36, 58 and 82 m. | Tap Set |
| Sky trial, Canyon run | X, Z | Choose the course while flying |
| Train, water taxi, Cybercab | T, B, C | Bottom bar |
| Switch service or camera | R changes routes. Use the ride panel for views. | Ride panel |
| Track a launch | V | Map → Launch camera |
| Frame a photo | P, drag or arrows, wheel, H to hide tools | Camera icon, drag, zoom slider, tap to hide tools |

**Riverwalk passport.** Open **Map → Passport** or **Missions → Riverwalk passport**. Follow the marker and press E or tap the prompt at each stand. You can visit in any order and pause between stops. All four stamps unlock a Chicago print in either mood. Opening the same exhibit from the field guide counts as a visit. Stamps require going there in the world.

**Free drive.** Hold Go or W to follow slower cars in your lane. Boost overrides following. Steer and check crossings yourself. In timed events you handle the braking.

**First flight.** Try the survey over Wabash Bridge. Brake before the beacon, then hover for 0.65 seconds. During a survey, delivery or Sky trial, R sets the height shown on the marker. Q and Space take over immediately unless the winch is latched. After manual input in free flight, R selects the nearest level first. In Canyon run you control altitude throughout. When a marker points straight up or down, release forward input and adjust height before you turn.

**Sound.** City ambience and the optional storm soundtrack have independent controls. Storm music starts off. Choose the supplied 2093 instrumental mix or the alternative [game tracks by Eric Matyas](public/music-credits.html). Open **Settings** for the soundtrack, detail, touch controls, sensitivity and reduced atmospheric motion. Station visits, milestones and race records are stored locally when the browser permits. The reset for station visits leaves mission records intact.

## Build and verify

Use Node 24 in `world/`. The source app uses Vite, TypeScript, Three.js and Rapier.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run preview
```

Visit the printed address, normally `http://localhost:4174/`. The preview serves the production build and portfolio, and prints a LAN address for a phone on the same Wi-Fi. Use `npm run dev` for source iteration. Append `?touch` to the world URL to exercise the touch interface on desktop or `?debug` to display render diagnostics. The field guide links to the motion studio at `/2047/character.html`.

**[Inspect a slow walk from the side](https://davidsura.com/2047/character.html?motion=walk&view=side&focus=feet&rate=0.25&outfit=storm)**. The studio runs the same collision and animation controller as the world. Choose **Feet** for a two-second trace of outsole contact, or **Face** to inspect the likeness. K pauses playback, → advances one simulation step, and Space jumps when the scene has focus. Cadence uses simulation time even at quarter speed.

To reproduce the motion and scene measurements, run the following in `world/`.

```sh
node --experimental-strip-types art/analyze-locomotion.ts
node --experimental-strip-types art/analyze-turns.ts
node --experimental-strip-types art/analyze-shoes.ts
node --experimental-strip-types art/measure-scene.ts --brief
node --experimental-strip-types art/measure-scene.ts --circuit --brief
```

From the repository root, `npm test` checks the public pages. `node scripts/package-pages.mjs` assembles `pages-dist/` and checks relative links. The [Pages workflow](../.github/workflows/world.yml) rebuilds from source on Node 24 and publishes a verified push to `main`. The root opens 2047. Existing portfolio section links still resolve in `portfolio.html`.

## How the city works

- [Streets](src/streets.ts) supplies the same centre lines to the [map and trip planner](src/directions.ts), [local traffic](src/city-traffic.ts) and [Roadster](src/drive.ts). The authored grid covers 852 × 706 m. Four vehicle bridges connect the banks. Wacker Drive and the river keep going east and west with repeated districts.
- [Circuit](src/circuit.ts) scores [courses](src/courses.ts). The [world](src/circuit-world.ts) and collision checks sample the same moving openings. [Rafa's rival car](src/pace-car.ts) shares the player's model and [Beck's inverter](src/inverter.ts) moves between vehicles. The [wheel](src/pier-stunt.ts) has its own record.

- [Player](src/player.ts), [gait](src/gait.ts), [avatar](src/avatar.ts) and [footing](src/footing.ts) separate fixed-step collision, continuous walking, joint pose and foot contact. The camera follows ground travel directly and eases vertical changes.
- [Dispatch](src/missions.ts) owns job state, partial routes, scoring and cargo. [Relay](src/relay.ts) and [flight trials](src/sky-trial.ts) keep independent best runs. A run longer than 180 seconds on foot or 240 seconds in flight retains its time without a replay path.
- [Airspace](src/airspace.ts) handles building, rail and moving obstacles. Free flight spans 8,192 m east to west with a height range of 2.9–205 m, subject to clearance. Repeated districts keep the corridor populated. This is an imagined district with finite flight limits.
- [World](src/world.ts) assembles models and instanced street details. [Water](src/water.ts) uses a moving reflective surface. [Traffic](src/traffic.ts) changes mesh detail by distance. Touch devices default to the direct renderer, with a 1.2 pixel-ratio cap. High detail can use the [HDR lens](src/lens.ts). Walking and diagonal key combinations leave render resolution unchanged.
- [Audio](src/soundscape.ts) synthesizes positional events. The [player](src/music.ts) streams one section of the selected [playlist](src/music-playlist.ts) at a time. [Photo mode](src/photo.ts) saves the rendered scene locally. The title illustrations under `public/art/` are separate from the interactive 3D scene.

## Blender assets

The editable build scripts live in `art/`. Exported models in `public/models/` are sufficient for web builds. To edit or regenerate models with Blender, use the individual commands below. The drone script reads `../FullDroneAssemblySura.glb`. Local working scenes under `art/source/` are ignored.

```sh
blender --background --python-exit-code 1 --python art/build_roadster.py
blender --background --python-exit-code 1 --python art/build_fleet.py
blender --background --python-exit-code 1 --python art/build_transit.py
blender --background --python-exit-code 1 --python art/build_drone.py
blender --background --python-exit-code 1 --python art/build_architecture.py
blender --background --python-exit-code 1 --python art/build_character.py
blender --background --python-exit-code 1 --python art/build_nature.py
```

The web build creates content-versioned gzip copies of the models alongside the raw GLB fallback. [Asset loading](src/assets.ts) supports browsers or servers that handle decompression differently. The character is a hand-authored likeness based on the provided references. Local source photos are excluded from the game build.

<details>
<summary>Historical release notes, asset provenance and research</summary>

These notes describe earlier builds. For the current controls and results, see the sections above and the [River Dispatch review](reviews/river-dispatch.md).

## Dasura 2047 — playable Riverwalk district

A Chicago-inspired browser world with third-person keyboard/touch walking, optimistic and storm moods, a repeating east/west district, four portfolio stations, glass-enclosed elevated trains, autonomous traffic and a repeating Starship launch/return. Blender-authored buildings, character, vehicles and spacecraft load as local GLBs in Three.js. The original portfolio remains available. The public artifact is deployed to GitHub Pages by the workflow in this repository.

## Run

From this directory, using Node 24:

```sh
npm ci
npm run build
npm run preview
```

Open `http://localhost:4174/`. The homepage opens Dasura 2047; the classic portfolio is at `/portfolio.html`. Previously shared `/#projects` and `/index.html#about` links still open the classic portfolio section. The preview prints a network URL for a phone on the same Wi-Fi. The host must stay awake and the firewall must permit the server. The printed IP can change. The server exposes built world files and public legacy portfolio assets; source and `.git` are excluded.

`npm run dev` starts Vite on 4173 for source iteration. The generated `../2047/` output is the static deployment artifact, with relative asset paths suitable for GitHub Pages. Use the production preview to verify legacy portfolio links. Existing vendored Three.js remains separate from the new renderer.

## Controls

MUSIC now plays the user-provided 2093 instrumental mix, supplied from the shared Drive folder on November 14, 2026. Waveform RMS and surrounding spectral changes identify 23 musical sections from the original 70:30 MP3. Boundaries are refined to local energy minima; 120-ms fade-ins and 250-ms fade-outs soften shuffled joins. Sections range from 1:51 to 5:25, at most 5.2 MB each, encoded as stereo 128-kbps MP3s in `media/2047-music/`. The complete mix is retained. These are edited sections, not verified song identities. A shuffled bag plays each section once per cycle and prevents immediate repeats across cycles. Audio streams through one reusable HTML audio element on explicit request; it is not fetched during initial world loading. Music pauses in daylight or hidden tabs and resumes the same section when returning. Source SHA-256: `cf724eac89d9564c3346aa3e26ca8ca116886c3db8be30fc91f6f70b4de01448`. This replaces the generated instrumental described in the older development notes below.

- Desktop: WASD/arrows, Shift to run, drag to orbit, E to inspect a nearby exhibit, Escape for the field guide.
- Phone: left thumbstick to move, drag the scene to look, Run toggle, nearby Explore button.
- The field guide offers quality, sensitivity, reduced atmospheric motion, an explicit touch-controls toggle, and a close-up character/outfit viewer at `character.html`. Every exhibit is also available from that guide.
- Optimistic/Storm changes lighting, fog, materials, rain and optional synthesized sound. Position and camera are preserved. Reset returns to the start. Sound starts only by user action.

## Assets and runtime

Three.js renders the scene; Rapier handles capsule collision. Nine pooled 132 m sections recycle east/west without increasing scene resources. The north/south extent remains bounded by the district; this is an endless corridor, not an infinite globe. Blender limestone, brick/stone and glass prototypes replace the flat building boxes. Near meshes have recessed glazing, mullions, chamfered trim, stepped crowns and roof equipment. Shared embedded PBR atlases supply material variation; distant versions use 32 triangles plus baked facade imagery. The detailed radius is 110 m in low quality and 180 m in high quality. The layout is Chicago-inspired rather than a surveyed reconstruction.

The central district has Chicago (the user's drone project only), Jackson (transportation including DasuraGo), and LaSalle (About David). Signs use metal casings, inset faces, raised mesh names and small caption textures. Recycled wayfinding posts cycle through eight Chicago station names without generating new meshes or textures. These are imagined 2047 routes, not an accurate CTA route map. The user's existing drone CAD model has been optimized into a GLB and placed inside a framed glass case. Blue, Pink and Red Japanese-style train sets follow different routes through clear tubes at 12, 20 and 29 m. Line speeds are 60/68/76 m/s, with deforming accordion gangways joining all three cars. Line-colored LED strips brighten and gain a small additive halo in storm mode, without a full-screen bloom pass. Pink and Red are visible on opposite sides of the Riverwalk and pass through purpose-built openings in Blender skyport buildings; actual mesh clearance is tested. Cybercabs, Cybertrucks and Tesla-style semis use instanced Blender meshes, pedestrian yielding and vehicle headway. Parked Cybertruck and Semi exhibits open hinged doors as visitors approach; moving traffic keeps doors closed. One Starship launches and returns to moving tower arms on a 90-second speculative cycle; a second remains parked. This is an artistic simulation, not a flight dynamics model.

Generate the editable Blender sources and exported GLBs from this directory:

```sh
blender --background --python-exit-code 1 --python art/build_fleet.py
blender --background --python-exit-code 1 --python art/build_transit.py
blender --background --python-exit-code 1 --python art/build_drone.py
blender --background --python-exit-code 1 --python art/build_architecture.py
blender --background --python-exit-code 1 --python art/build_character.py
blender --background --python-exit-code 1 --python art/build_nature.py
```

Blender 5.3 was used. The scripts retain local working scenes under ignored `art/source/`; runtime assets are in `public/models/`. The drone generator reads the existing `../FullDroneAssemblySura.glb`. Public GLBs total approximately 7.72 MB; the complete build is approximately 13.84 MB uncompressed. The character is approximately 2.12 MB (under 28k visible triangles and 14 primitives per outfit); the architecture kit is 1.46 MB. This exceeds the original 10 MB uncompressed allocation by approximately 3.84 MB; compressed transfer and cold-network behavior still need deployment measurements. The embedded Rapier WASM still causes Vite's large-chunk warning. Actual transfer size depends on hosting compression. License notices are emitted into the build. No remote runtime assets or inference service are required.

David is now a Blender-authored skinned mesh whose connected anatomical head topology derives from the official MakeHuman CC0 base mesh and male-young shape target with one shared 16-bone rig for both outfits, natural body proportions, modeled face/hands, a shorter neck and textured sandy-blonde tapered hair moved back from the forehead. It remains an authored likeness approximation, not a photogrammetry scan or final cinematic portrait. Cream Patagonia fleece has teal trim and fabric detail; the storm outfit is a graphite Arc’teryx-style shell with a continuous hood/shoulder drape. Reference photos are never bundled. The close-up viewer shares the world avatar. Movement uses fixed-step acceleration/braking, bounded turning, distance-driven knee/foot motion and interpolated rendering. The motor uses a single ground elevation with horizontal capsule sweeps: no stairs, slopes or jumping. Vehicles yield and use seven reusable moving collision boxes; they do not simulate vehicle crashes or deformation.

Street trees now use Blender branching trunks and cutout leaf sprays: 400/68 triangles per near/far tree, with shared instancing and 60 m low-quality / 100 m high-quality detail radii. Shrubs use 86/26 triangles. Nature is culled past 300 m and bounded across streamed districts. Pavement uses metric world-space concrete, restrained aggregate/weathering, normal/roughness maps and 1.2 × 0.6 m staggered joints; wet concrete stays non-metallic.

Water uses one continuous world-space surface, layered moving wave gradients, Fresnel reflections, bank tint and rougher storm ripples. A mirrored camera captures the actual scene at 512 pixels/30 Hz, or 256 pixels/15 Hz in low quality, with early updates for camera movement. Only the reflection texture is reduced; the main scene keeps stable resolution. Reduced motion freezes wave animation. This is a surface shader, not a fluid simulation. Lighting uses two cached day/storm environment probes, real-time sunlight and a tighter player-following shadow volume. No full-screen SSAO/bloom pass is added on phones. Cycles indirect-light baking remains a future art milestone.

## Verification and review

Run `npm test` here for regression tests and `npm test` at the repository root for the seven-page security checks. `npm run build` includes strict TypeScript. CI repeats checks without deploying. The current regression suite passes; see the latest milestone below for coverage. The suite covers movement, simultaneous touch input, collision replacement across streamed seams, resource bounds, avatar geometry, vehicle headway, continuous train routes, actual GLB tunnel clearance, spacecraft/tower clearance water reflection state/caching/disposal, actual skinned sole clearance, outward normal-map pixels, facade bounds/LOD budgets and sign resource reuse.

The preceding pass independently reviewed asset transforms, skinning, textures, resource lifetimes, LOD, signs and rail portals. Confirmed fixes include incorrect embedded character normal maps, 11 cm of facade trim exceeding its collision footprint, an old environment-intensity assignment overriding the new lighting, and the character viewer CSP blocking embedded image blobs. The viewer now permits image/fetch blobs while keeping scripts same-origin. Headless geometry fixtures now share a loader while retaining actual exported material metadata. Prior review resolved train/tunnel clipping on tight bends and Starship flap/catch-arm interference. Earlier review fixes preserve camera canopy collision, immediate pause/input cleanup, and stable main render resolution after movement. The reviewer rechecked these fixes and found no remaining confirmed defects in the reviewed scope. This is not a claim of final visual realism or device certification.

Earlier browser checks on this Mac covered the new facades, dimensional signs, lowered trains on both sides and daylight/storm rendering without shader errors. Sampled views were around 120 fps, 224–258 draw calls and 476–525k triangles at DPR 1.2; these are local samples, not mobile benchmarks. Portrait control bounds remained inside the tested narrow viewport; forced touch controls and browser-size checks do not establish physical phone GPU performance. The textured character viewer was checked in both outfits after the CSP correction, with no new texture-load errors.

The current pass adds independent checks of actual character joint indices, skin weights, normals, meaningful scalp vertex colors, hair alpha cutouts, foliage pools and gangway winding. Review caught and fixed inward-facing gangway triangles on bends and inaccurate asset-provenance wording. Browser QA additionally corrected missing scalp color (COLOR_1 versus COLOR_0), skin escaping above the collar, and overly periodic pavement shading. New browser checks show both moods, LED strips, foliage and concrete without shader or texture-load errors. The 390 × 844 viewport was verified via DOM; controls fit and thumbstick input moved the player. These are browser checks, not physical phone measurements.

**Physical iPhone/Android testing, 10-minute thermal runs, cold-cache throttled-network loading and GPU context-loss recovery remain unverified.** Planning Gate 1 remains open. Further likeness refinement, environment art and indirect-light baking remain necessary for the full cinematic realism target.

`?debug=1` exposes visible performance/position counters; `?touch=1` forces touch controls and the mobile quality default. They are diagnostic options, not device emulation. The full plan and handoff diagram are in the parent project's `docs/` folder.

## Neon, portfolio and character refinement

Recessed shop windows, glass doors, handles, canopies and interior-display atlases add ground-level depth. Cyan/magenta/amber strips and separate cached environment probes add storm reflections without per-window lights or per-frame reflection cameras. The river still reflects the actual scene; glazing uses an approximate environment probe, not a real-time mirror. Twenty shared architecture batches and near/far LOD remain bounded.

Fast trains leave route-following, tapered neon exposure trails only in storm mode. All three lines share one 300-vertex ribbon mesh; reduced atmospheric motion disables it. The scene keeps stable resolution and has no full-screen motion blur.

Chicago highlights only the drone, Jackson highlights DasuraGo with a user-started video screen, and LaSalle introduces David. Two first-visit quest markers persist completion locally and can be restored from the field guide. The trucking video shares one VideoTexture with an accessible HTML player and is loaded only on request; its approximately 16 MB recording is additional to the world build. Playback pauses while hidden or away from the station. The preview supports byte-range video requests.

The legacy home page features only Drone and DasuraGo, removes résumé links, and puts the interactive drone model in its hero (first on narrow layouts). Inter handles body/UI reading; Space Grotesk distinguishes headings and station identity. Both are self-hosted with their open font licenses: [Inter source](https://github.com/rsms/inter), [Space Grotesk source](https://github.com/floriankarsten/space-grotesk). Reflection/video implementation references: [Three.js PMREMGenerator](https://threejs.org/docs/pages/PMREMGenerator.html), [MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html), [VideoTexture](https://threejs.org/docs/pages/VideoTexture.html). Vehicle source references are recorded in `art/vehicle-references.json`.

Character updates restore sandy blonde hair and the visible Patagonia chest patch. Reachable stance/stride distances replace clamped leg poses; heel/toe roll, support-foot compensation, pelvis rise and opposing arms improve side-view motion. This is procedural animation with rigid shoes, not motion capture.

Independent review covered actual GLB geometry/skinning, collision integration, bounded graphics resources, pending video playback, marker overlap and the portfolio changes. Confirmed fixes include old frontage panels obscuring new storefronts, missing parked-display collision registration, interrupted video playback losing intent, overlapping edge markers and the camera entering the avatar near large exhibits. Browser checks cover both moods, working station video, quest completion, the drone hero, and 390 × 844 control bounds. Physical phone GPU/thermal performance and Safari video playback remain unverified.

## Delivery behavior, contact fixes and optional music

Three delivery drones use predefined central-district routes validated against building, canopy, foliage and rail bounds. They collect a visible parcel, climb, cruise, descend, deliver, then return; occupied pads and nearby drones cause a hold. Packages attach below the body and appear on delivery pads. Six pads have walking/camera collision, and eight shared instance batches keep rendering bounded. This is a safe-corridor simulation, not general free-flight pathfinding or real drone autonomy. Actual-world tests exercise complete deliveries against the assembled scene.

Rail stems now sit on mounting plates above their curbs rather than intersecting the curb face. Street lamps and station columns also have surface-mounted bases, and benches have grounded supports. The character neck tapers into open folded collars; actual skinned geometry is tested through idle/walk/run. The storm hood now clears both ears.

In the preceding pass, MUSIC was independent of the environmental-sound button and started off. It played an original eight-bar dark synth/sub-bass/half-time instrumental in storm mode. It contains no sampled recording or copied melody. The stereo loop is synthesized once on first request (about 2.66 MiB PCM), then played by one looping source. Daylight, hidden tabs and disabled music fade/suspend playback. Unit tests cover opt-in, toggle races, permission failure and delayed suspend completion; hardware audio output and physical Safari remain device checks.

Final local verification for this pass: **68 regression tests**, strict TypeScript/Vite build and **seven-page security checks pass**. Independent review fixed a delayed music-suspension race and increased the drone envelope to contain rotating rotors; a regression sweeps delivery segments against 1,973 actual rendered rail instance bounds. Final browser checks show the blonde crown, continuous neck/collar, both project markers, delivery parcels and separate music/environment controls, with no console errors. New controls fit the verified 390 × 844 portrait viewport. Model files total **7,359,896 bytes** and built files **13,468,819 bytes**. Character: **1,761,004 bytes**, 26,958 fleece / 20,849 storm triangles, unchanged 12/11 draw primitives. Dense scalp-following blonde coverage replaces the previously exposed crown. Actual phone frame times, thermals and audio output remain unverified.

## Movement, music and publication research

The movement work follows Daniel Holden’s [code/data displacement analysis](https://www.theorangeduck.com/page/code-vs-data-driven-displacement) and [foot-locking recipes](https://www.theorangeduck.com/page/inverse-kinematics-foot-locking): stance contacts should stay fixed in world space, animation travel should match the controller, and transitions should preserve continuity. [Three.js AnimationAction](https://github.com/mrdoob/three.js/blob/dev/docs/pages/AnimationAction.html.md) provides time-warped crossfades for future authored walk/run clips. This character still uses procedural motion, so integrating mocap requires retargeting and contact review; choosing an engine does not supply that animation quality automatically.

Music reference search found the [official 2093 release and track listing](https://www.universalmusic.ca/2024/02/16/yeat-releases-new-album-2093/), but did not establish an official instrumental download licensed for this website. Producer alternatives include [Sixxx’s 2093 type beat](https://www.soundclick.com/track/15225210/sixxx123/yeat-type-beat-2024-2093-p-sixxx) and [FASSounds’ Cyberpunk Action](https://pixabay.com/music/trap-cyberpunk-action-japan-style-trap-216534/). These are audition/licensing candidates, not bundled tracks. The public runtime uses an original 16-bar industrial-trap instrumental with stronger bass, harmonic synth hits, stereo echoes and breakdowns. It contains no Yeat recording, extracted stems or copied melody; the independent optional control is retained. The single generated stereo buffer takes approximately 4.88 MiB, with no audio download.

Publication uses an explicit Pages artifact containing only the world, the portfolio, Drone/DasuraGo case studies and their public assets. Development sources, résumé PDFs and the old Sled/Web Business pages are excluded from the deployed artifact. GitHub Actions tests, builds, packages and deploys only pushes to `main`; pull requests only verify. References: [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) and [Pages REST API](https://docs.github.com/en/rest/pages/pages).

## Vertical logistics and motion refinement

Delivery decks attach to the south building facades at 4.5, 9 and 15.5 m, with wall anchors/brackets and lit landing marks. Each drone retains one visible parcel through pickup, release, inspection, recollection and return to its source. This is a reusable round-trip logistics demonstration; parcels never scale to zero or get respawned. Routes and platform clearances are validated against the real assembled world and rail geometry. Ten shared rendering batches remain fixed.

World-space stance locks, lateral leg IK and ankle compensation preserve support-foot contact through direction/speed changes; the torso responds subtly to turning and acceleration. This remains procedural motion on flat ground. Cars and semis now use smooth acceleration/braking, full-length headway and pedestrian yielding in the correct right-hand lanes. Recycling is beyond the camera’s far plane; the current road network still uses two straight lanes rather than intersections or lane changes.

Hair now has more root/fibre variation, clumped crown detail and a wider side fade. Chin, cheeks, lips and eye shading were refined; the complexion’s cheek/jaw UV seam was removed. The face remains an artistic approximation, not a photoreal scan.

## Publication review — November 14, 2026

Independent review confirmed and fixed two physical-contact gaps: the player could enter a yielded road vehicle, and a returned drone’s rotor could extend beyond its ground pedestal’s protected area. Seven stable road collision boxes and camera proxies now follow actual model bounds; Rapier updates these without rebuilding static colliders each frame. Ground delivery plinths are now 2.5 m wide, physically matching the protected rotor envelope. The storm garment has white Arc’teryx chest embroidery; the optimistic fleece retains Patagonia.

Current artifact: **7,721,064 bytes of GLBs**, **13,835,180 bytes of world files**, approximately **75.51 MB for the complete portfolio artifact** including existing on-demand project media and the full interactive drone assembly. These are file sizes, not compressed network-transfer measurements. Final character: **2,122,172 bytes**, 26,876 fleece / 21,499 storm triangles, 12 draw primitives per outfit. Actual phone thermal behavior, Safari audio and cold-network performance remain release observations to collect; desktop browser checks are not hardware certification.

Final release checks: **80 world regression tests**, strict TypeScript/Vite production build, seven-page static security validation and all staged relative links pass. The independent reviewer completed adversarial, confirmed-defect and code-health passes with no remaining confirmed blockers.

## Research, licensed soundtrack and gait — November 15, 2026

State–Lake is the fourth station: an animated rheometer/robot bench introduces undergraduate rheology data analysis and a separate, explicitly forward-looking autonomous-lab vision. The linked Research case study does not claim that David already automated the laboratory. Three project markers share the discovery state. A dismissible top reminder appears after 15 seconds of active exploration and disappears after ten more seconds.

The current runtime replaces the previous mix with Eric Matyas’s **Cyberpunk City**, **Future Noir**, and **Endless Cyber Runner**, composed for games and licensed CC BY 4.0. Original files and terms: [Cyberpunk City](https://opengameart.org/content/cyberpunk-city-looping), [Future Noir](https://opengameart.org/content/future-noir-looping), [Endless Cyber Runner](https://opengameart.org/content/endless-cyber-runner-looping). Local stereo MP3s are normalized to −20 LUFS / −2 dBTP, with short fade-ins. Attribution and edits are disclosed in `/2047/music-credits.html` and THIRD-PARTY-NOTICES. Older music remains in repository history but is not shipped. Rain and music use independent gain buses into a shared compressor; occasional synthesized thunder ducks the music. Playback still starts off and requires opt-in. Tests cover audio lifecycle/races; hardware sound quality is not established by those tests.

Locomotion references included [Pablo Mesquida’s procedural locomotion](https://github.com/PabloMesquida/three-procedural-locomotion), [IK-test](https://github.com/MULUALEM-TEKLE/IK-test), and [Daniel Holden’s foot-locking article](https://theorangeduck.com/page/inverse-kinematics-foot-locking). Searches on X did not return accessible useful technical details, so no X post is represented as implementation evidence. Distance-driven cadence, walking double support and running flight are tested against the actual skinned shoes. The side-view correction carries the torso forward, solves reachable hip height before IK, matches swing/stance endpoint velocity and acceleration, and rolls around heel/toe pivots rather than dragging the ankle through the outsole’s lowest-point locus. The previous walk measured knee spikes of 54.8 rad/s and 13,158 rad/s²; the new steady-walk regression bounds speed below 18 rad/s and acceleration below 700 rad/s². This is still procedural animation, not motion capture.

Direct visual review: `/2047/character.html?view=side&motion=walk` (or `motion=run`). The preview translates the character and follows it with the camera, so planted-foot checks are not invalidated by walking in place. Default idle controls are unchanged. Native browser automation was unavailable for the final pass; user-facing local previews were opened, while geometry, state and release checks were automated.

## Portfolio analytics

The GA4 Web stream is configured in `../assets/analytics-config.js` with David’s public Measurement ID. It is **not a credential**. The public `/analytics/` page launches the real private Google Analytics dashboard and explains reports/custom definitions; no account keys, visitor data, fake counters or client-side password gate are exposed. `/analytics/privacy.html` explains collection and controls. The Google tag is loaded only on consented production visits, with advertising features off; localhost, owner setup pages, DNT, GPC and browser-level owner exclusions never install tracking. The homepage redirect is not tracked separately.

Events: `project_view` (case-study, featured section or station), `project_link_click`, `station_open`, `world_enter`, `project_video_start` (station screen), `contact_click`, `resume_click` if such a link is present, and `portfolio_engagement` with `active_seconds`. The custom attention clock excludes hidden/unfocused time, pauses after 60 seconds without interaction, flushes in 15-second batches/context changes/page exit, and attributes each time slice to only one context. Queries, fragments and full referrer paths are not copied into configured event URLs. Default GA4 page engagement and custom active seconds are different metrics: do not add them together. The consented sample is not a complete census; blockers and denied consent reduce reported counts, and exit events are best-effort.

After activation David must verify Realtime in his own account and register `project_id`, `surface`, `station_id`, and the Seconds metric `active_seconds` in GA4 Custom definitions. The report launcher has the steps; custom metrics are not retroactive. Disable redundant enhanced-measurement history/form/search/click/video features in the Web stream and do not install the supplied GTM container alongside this direct GA4 integration. Reference: [manual page views](https://developers.google.com/analytics/devguides/collection/ga4/views), [consent mode](https://developers.google.com/tag-platform/security/guides/consent), [GA4 CSP](https://developers.google.com/tag-platform/security/guides/csp), [engagement time](https://support.google.com/analytics/answer/11109416).

Release verification: **105 regression tests**, strict TypeScript/Vite build, **12-page security checks**, and all published relative HTML links pass. Analytics tests use an injected browser/tag double: they establish consent gates, sanitization, timing, one page view per document and suppression during blocked/late loads. They do not prove delivery into David’s Google account; that needs his Realtime confirmation after a consented live visit.

## Soft steps, neutral stopping and Spacebar jump — November 15, 2026

This pass replaces the earlier permanently staggered stop and flat-ground/no-jump motor. Walking now uses about 5 cm of outsole clearance (formerly 11.5 cm), 60% stance/double support, a closer landing, loading-response cushioning and small lateral weight transfer. Swing/stance position, velocity and acceleration remain continuous. On the actual skinned rig, sampled steady-walk knee extrema fell from roughly 77° to 59°; peak angular speed from 15.2 to 11.0 rad/s and acceleration from about 482 to 342 rad/s². These are measurements of this model, not independently validated human motion-capture comparisons. The new regression limits are 12 rad/s and 400 rad/s².

Stopping no longer freezes the stride and relies on a fading lean. Two low, sequential repositioning steps restore a level, upright stance with feet under the body. Restarting during that transition chooses the supporting leg, preserves its world contact and eases free-foot targets over 200 ms. Idle does not invent repeated repositioning steps. Running increases the forward torso lean to about 16.6°, swing clearance to 32 cm and flight-related pelvis rise to 8 cm. The airborne interval has a zero-velocity-ended pulse.

Space initiates one jump per key press while grounded; held Space, presses in menus, and midair double-jump requests cannot queue another jump. A touch Jump button provides equivalent access. The 150 ms preparation bends the knees before a 4 m/s launch, followed by 9.81 m/s² gravity (about 0.815 m rise / 0.815 s flight on level ground). The real capsule sweeps vertically against world colliders, cancels ascent at a ceiling, lands on prop tops, falls after leaving them, and retains infinite support through streamed seams. Autostep remains off. A downward support probe during preparation avoids Rapier's degenerate zero-length sweep; a sub-millimetre pavement-contact correction preserves the original stable ground elevation. The collider now covers the character’s full height. Input interruption cancels pending preparation but does not strand an airborne body; gravity can still settle it.

The avatar uses a brief airborne tuck, extends for touchdown, absorbs landing through the knees, then settles back to standing. The standalone character viewer includes Walk / Run / Stand / Jump and Space support. Stand deliberately exercises the finish-step transition; `/2047/character.html?view=side&motion=walk` is a direct review link.

Research references: [published CMU-comparison methodology](https://locomotion.pablopx.com/docs/naturalness.html), [walking / idle / jump parameter reference](https://locomotion.pablopx.com/docs/parameters.html), [Holden’s contact locking](https://theorangeduck.com/page/inverse-kinematics-foot-locking), [Rapier movement, collision and gravity](https://rapier.rs/docs/user_guides/javascript/character_controller/). These informed lower clearance, contact-aware transitions, support selection and explicit vertical physics; the library was not installed or substituted for the existing rig.

Verification: **113 tests**, strict production build, static security checks and public-link packaging. New checks cover sixteen stopped stride positions, upright alignment, idle stability, interrupted restarts, stronger running flight, keyboard edge triggering, real player integration, stationary takeoff/apex, ceiling/wall sweeps, prop landings, stepping off, reset, pending-jump cancellation and 30/60/120 Hz partition independence. `art/review_motion.ts` renders CPU contact sheets from actual skinned geometry to ignored `art/previews/` for side-view inspection; these intentionally omit texture decoding and are not browser screenshots. Full live browser/material playback and physical-device feel still need user review.

## Exploring above the Riverwalk

Cross Wabash Bridge and turn left to jump up the four River Steps terraces. Near the central riverfront, choose **Fly drone** (F) to pilot the survey aircraft with the walking controls. **Level** (R) selects 36, 58 or 82 metres. **End flight** returns to the operator’s position. The field guide can export the current ground or aerial view as a JPEG postcard.

The movement pass lets the head and chest anticipate changes of heading and gives the arms separate swing timing. It preserves jump, landing, foot placement and the transition back to standing. The harbor now launches two distinct stages, separates them aloft and returns them to the tower. Cybercab glazing, trim and wheels were rebuilt in Blender. Moving headlights and brake lights show up on wet roads. The skyline now has ground between distant towers, more detailed lit rooms, varied tree crowns, rain rings and softer pavement joints at a distance.

The optional storm soundtrack defaults to shuffled segments of the supplied 2093 instrumental mix. The field guide also offers the previous game soundtrack with its existing credits.

</details>
