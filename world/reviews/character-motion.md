# Character and locomotion review

## Why each step felt heavy

I measured the original implementation at commit `31ba2cd` before changing the gait. On unobstructed level pavement the rendered root advanced uniformly through each walking and running step. The pelvis and knee accelerated sharply as the animated ankle approached full extension, especially during running. From the side the torso dipped and the recovering foot had to speed up to finish the step.

The revised gait spreads the shoe’s forward recovery across the swing, rolls over the toe earlier in the run and gives the pelvis one continuous rise and fall per footfall. The recovering leg bends to absorb part of the reach correction. The walk permits double support. During the run both shoes clear the pavement together.

| Steady-state measurement | Walk before | Walk after | Run before | Run after |
|---|---:|---:|---:|---:|
| Rendered root speed, min–max (m/s) | 1.70–1.70 | 1.70–1.70 | 4.60–4.60 | 4.60–4.60 |
| Peak pelvis vertical acceleration (m/s²) | 50.28 | 20.30 | 225.69 | 23.12 |
| Peak knee angular acceleration (rad/s²) | 342.08 | 160.34 | 2938.51 | 739.26 |
| Peak knee angular speed (rad/s) | 11.00 | 7.77 | 25.26 | 15.36 |
| Peak forward ankle speed (m/s) | 7.29 | 6.39 | 12.88 | 11.25 |
| Right outsole clearance, min–max (cm) | 0.6–5.6 | 0.6–5.5 | 0.6–32.6 | 0.6–28.3 |
| Samples with right shoe within 12 mm of pavement | 64.3% | 62.7% | 40.9% | 38.6% |

Reproduce from `world/` with `node --experimental-strip-types art/analyze-locomotion.ts`. The probe samples the interpolated Rapier motor, the actual exported skeleton and the lowest skinned outsole vertex at 240 Hz. It discards two seconds of acceleration and measures the next six seconds. Accelerations are finite differences of the animation. These values measure changes in the rendering and are not force-plate or clinical measurements.

## Independent challenge and revisions

A separate reviewer exercised the production keyboard input and controller. They found an additional failure that straight-line analysis missed. The shoe could teleport 44 cm in one 120 Hz frame when a corner forced its planted anchor out of reach. A first fix removed the teleport but allowed sustained sliding. Raising the recovering shoe alone produced an unsupported walking turn.

The final controller places footsteps along actual velocity while the torso turns, shortens the stride during pivots and braking, keeps the stance anchor in world space and carries its offset into toe-off. A nearing foot can commit its landing point before a sharp turn finishes. Another reviewer identified an overly crouched intermediate walking pose. Minimum knee flexion now reaches 16° during a steady walk, down from 24° in that intermediate version.

Across the final independent sweep of walking and running corners, reversals, stopping, restarting and speed changes, four different starting phases and 30/60/120/240 Hz, walking retained at least one shoe within 15 mm of the ground. The largest measured grounded travel in a 100 ms window was 2.93 cm. The tracked point is the previous frame’s lowest outsole vertex, so it includes some heel/toe rolling. `tests/transition-contact.test.ts` retains regression coverage. These measurements cover simulated frame pacing on flat ground. Stairs, slopes, crowd collisions and physical handset frame times require separate measurements.

## Character appearance

The original portrait had an abrupt value change between the close-cut scalp and pale rigid-looking locks. Its uniformly raised arcs and square ends were conspicuous in profile. The regenerated Blender model uses shorter, tapered, overlapping locks with nearest-surface projection around the temples and crown. The directional scalp grain lightens toward the crown to meet the sandy-blond roots. The eyeballs fill more of the socket and the brows sweep outward. Both weather outfits retain their shared skeleton and clothing labels.

The sunny outfit uses 27,008 triangles and the storm outfit uses 22,435, with 12 visible mesh primitives each. These are asset budgets. Motion remains procedural, and the cheek, jaw, eyes and hair cards still read as a stylized likeness in a tight portrait. The references guided the sculpt and materials; no photo pixels were added.

## Research and tooling

The contact checks follow Johansen’s analysis of foot sliding and the importance of a consistent footbase throughout stance. Holden’s treatment of foot locking explains why an end effector can hold a world-space point while the pelvis moves, and why a near-straight knee needs care. This implementation applies those principles to the existing two-bone rig. [Johansen, Automated Semi-Procedural Animation](https://runevision.com/thesis/rune_skovbo_johansen_thesis.pdf) · [Holden, Inverse Kinematics and Foot Locking](https://theorangeduck.com/page/inverse-kinematics-foot-locking)

Ubisoft’s motion-matching work uses the relationship between pose history and intended trajectory to select transitions. The present controller uses measured velocity and turning demand directly. Recorded walking, running and pivot clips would be the next source of asymmetry, shoulder timing and individual posture if the project acquires a suitable performance. [Ubisoft La Forge, Introducing Learned Motion Matching](https://www.ubisoft.com/en-us/studio/laforge/news/6xXL85Q3bF2vEj76xmnmIu/introducing-learned-motion-matching)
