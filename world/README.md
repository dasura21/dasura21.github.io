# Dasura 2047 — playable Riverwalk district

A Chicago-inspired browser world with third-person keyboard/touch walking, optimistic and storm moods, a repeating east/west district, three portfolio stations, glass-enclosed elevated trains, autonomous traffic and a repeating Starship launch/return. Blender-authored buildings, character, vehicles and spacecraft load as local GLBs in Three.js. The original portfolio remains available. The public artifact is deployed to GitHub Pages by the workflow in this repository.

## Run

From this directory, using Node 24:

```sh
npm ci
npm run build
npm run preview
```

Open `http://localhost:4174/2047/`. The preview prints a network URL for a phone on the same Wi-Fi. The Mac must stay awake and the firewall must permit the server. The printed IP can change. The server exposes built world files and public legacy portfolio assets; source and `.git` are excluded.

`npm run dev` starts Vite on 4173 for source iteration. The generated `../2047/` output is the static deployment artifact, with relative asset paths suitable for GitHub Pages. Use the production preview to verify legacy portfolio links. Existing vendored Three.js remains separate from the new renderer.

## Controls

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

## Landing page and supplied recording

The domain root redirects directly to `/2047/`; the previous home page remains at `/portfolio.html`, linked from the field guide and project back-links. Storm music now streams the user-supplied `Yeat - 2093 [Full Album - Instrumental Version].mp3` from the provided Drive folder, only after opt-in. This replaces the generated runtime track; the complete album is one continuous recording, not separate selectable tracks. Daylight, hidden tabs and the off control pause playback. The upload itself does not establish independent licensing verification.

## River survey release

From the Riverwalk, choose **Fly drone** (F), steer with the walking controls and drag to look. **Level** (R) switches among 36, 58 and 82 metres, and **End flight** restores the walking view. Open the field guide to save the current ground or aerial view as a postcard. The pilot stays on the ground while the survey camera is connected.

The scene review addressed running cadence and clothing articulation, glazing and light spill from vehicles, upper-floor interiors, distant ground beneath the skyline, pavement shimmer, rain impacts and variation between tree crowns. The harbor demonstration now has a lower booster and an upper spacecraft that separate and return on different paths. Existing trains, stations and delivery routes were checked against the regression suite. Camera flight adds vertical exploration while pedestrian travel remains at street level.
