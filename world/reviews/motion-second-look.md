# Independent walk and run review

The original turn defect reproduced with the game's keyboard controls. After two seconds of forward walking, switching to the right moved a point on the planted outsole 44.4 cm in one 120 Hz frame. It stayed 6–7 mm above the avatar's ground plane throughout. Letting go of Shift during a straight run could move a shoe 27.8 cm in one frame.

The corrected controller carried the footprint through toe-off, turned in shorter steps, and kept a support foot through walking reversals. The revised quick restart also cleared a stranded footprint that had pulled the pelvis down to 47 cm.

## Side-view poses

Measurements use the exported character and the production player on flat, open pavement. Angles and clearances below come from a one-second steady segment at 120 Hz.

| Measurement | Walk, 1.7 m/s | Run, 4.6 m/s |
| --- | ---: | ---: |
| Knee flexion range | 16–56° | 22–126° |
| Forward spine angle | 4.3° | 16.8° |
| Peak clearance of one outsole | 5.5 cm | 28.3 cm |
| Peak clearance of the lower of the two outsoles | 0.7 cm | 8.7 cm |

The side view shows the walking heel rolling up as the trailing leg leaves the pavement. The running pose has a higher recovering knee, bent elbows, a forward torso and a visible interval with both shoes in the air.

## Changes of direction and speed

I switched directions, toggled Shift, released movement, and restarted after a 350 ms pause. Each action started at four different points in the gait. The probe sampled the actual skinned rubber sole and followed the same mesh vertex between adjacent frames so that a moving contact point during heel roll would not count as a teleport.

| Display rate | Largest single-frame horizontal movement with both samples below 12 mm | Largest accumulated movement in 100 ms with consecutive samples below 8 mm |
| --- | ---: | ---: |
| 30 Hz | 3.35 cm | 1.75 cm |
| 60 Hz | 2.85 cm | 0.78 cm |
| 120 Hz | 2.58 cm | 2.93 cm |
| 240 Hz | 0.61 cm | 1.03 cm |

At all four rates, at least one shoe stayed within 15 mm throughout the walking corners, reversals, stops and interrupted stops. At 120 Hz, the quick walking restart kept the pelvis at or above 77 cm. The largest residual near-ground movement in that sweep occurred during a walking corner. The 30 Hz and 120 Hz figures vary with which part of contact falls between samples.

The permanent regression in `tests/transition-contact.test.ts` exercises 40 keyboard sequences against the player, Rapier motor and exported skeleton. All 26 focused avatar, gait, settling, jump and transition tests passed. The review used CPU skinning and software-rendered side profiles. Physical-device frame pacing and uneven-ground contact remain outside these measurements.

The straight-line benchmark also samples pelvis acceleration at 240 Hz. The overlay uses the previous public release and this build at the same forward speeds.

![Previous and revised vertical pelvis acceleration during walking and running](pelvis-acceleration.svg)
