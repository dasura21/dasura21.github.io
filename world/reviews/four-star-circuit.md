# Four Star Circuit · playtest report

[Play Dasura 2047](https://davidsura.com/2047/) · [Controls and build](../README.md) · [Earlier River Dispatch review](river-dispatch.md)

Start with **M → Meet Rafa → E → Race**. The orange car sets the pace and can pass through you. The flags score your line. Slalom left before the second gate, slow down before Wells and stay in the box for one second at the finish. A star requires finishing within the class limit. Beating Rafa is a separate goal.

![The two Roadsters at the Lake Street start in the storm](evidence/fulton.jpg)

## Where the difficulty comes from

| Host | Street | Pro | Decision under pressure |
| --- | ---: | ---: | --- |
| Rafa | 68 s | 43 s | Spend boost on a straight or brake early enough for the next flags. The ghost finishes in 48 or 36 seconds. |
| Lyra | 72 s | 52 s | Remember three new phrases. Save a diagonal step or spend two seconds to replay the phrase. |
| Jun | 66 s | 42 s | Carry speed into a moving opening or hover for the next cycle. A clean entry still requires a clean exit. |
| Beck | 66 + 77 s | 42 + 48 s | Cross live traffic, stop for pickup, then change altitude across Kinzie. Each leg has its own deadline. The record adds both legs. |

Pro narrows the drivable gaps, speeds up the moving openings and asks for longer phrases. A missed gate can cost time and position. On a reset, the clock waits for input so a touch player can replace both thumbs. M pauses the run. Backspace rewinds to the last gate for three seconds. The same key replays a phrase for Lyra.

![Lyra conducting the first phrase with a pair of spectators at Echo Pavilion](evidence/echo.jpg)

Jun also offers a **24-second wheel stunt**. Rise through blue, hover at 45 m and face the gate. Green predicts the open sector *at arrival* from the drone's heading and speed. Fly forward without boost until clear of both sets of spokes. Reduced motion holds a fixed opening. The stunt has a separate time and paint reward, so it cannot overwrite a Thread the sky time or give a fifth star.

![Aiming for the upper gap in the Pier 47 observation wheel with touch controls](evidence/pier-wheel.jpg)

## What playtests changed

Independent reviewers tested the city, driving, mission rules, street arrivals and handoffs in several passes. Browser sessions checked what a player can see and operate. Scripted runs used the game's controls, collision geometry and scoring to isolate timing and clearance failures.

| Reproduction | Change | Regression coverage |
| --- | --- | --- |
| Rotate the phone on the starting grid, then try the relay on a 320 px screen. | Centre the solo shot, fit the gantry below the clock, keep the map clear of both thumbs and hold a steady camera with reduced motion. | [Starting grid](../tests/pace.test.ts) |
| Hold the centre of Lake Street, clip a flag or cross a moving gate backwards. | Check the width of the car, direction of travel and the entire flight through the tunnel. | [Circuit rules](../tests/circuit.test.ts) |
| Aim back into a sleeve, turn during a wind gust or hover a little above the receiving pad. | Aim at the exit, give altitude guidance and require a stable hover within the receiving zone. | [Flight and relay](../tests/circuit-play.test.ts) |
| Depart on a brief green light after using Face gate in the storm. | Account for the slanted approach, acceleration, both wheel faces and the delay between seeing green and moving. | [Pier 47](../tests/pier-stunt.test.ts) |
| Enter Wacker at an angle, approach a turning truck or park near a narrow crossing. | Project the bumper span onto the crossing, wait for the truck's tail and keep exits off the water. | [Driving](../tests/drive.test.ts) and [traffic](../tests/city-traffic.test.ts) |
| Miss a turn or follow the pin from the opposite lane to a host. | Keep the turn visible through the junction, reroute after a miss, move rail supports and lead the player along clear pavement. | [Directions and parking](../tests/directions.test.ts) |
| Interrupt the relay after stopping the car, or dock near the edge of a narrow screen. | Save the first leg per class. Keep the same inverter in view while it moves from the roof rack to the skids and onto the receiver. | [Handoff shots](../tests/inverter.test.ts) |
| Play muted, lose a phrase or replay a slower win. | Mirror the organ notes with labelled pads and count lights. Distinguish a completed run from a new record. | [Sound](../tests/audio.test.ts) and [circuit results](../tests/circuit.test.ts) |

## Measurements and limits

- **Browser.** Tested golden hour and storm, desktop and touch layouts from 320 × 568 to 1344 × 800 including portrait 390 × 844 and landscape 844 × 390. Drove, missed a gate, paused, restarted, parked and walked. Finished Sound check in 60.4 s with keys in the portrait layout and flew the wheel in both moods. Verified local records after reload. At enlarged preview sizes some stationary text softened. It stayed sharp in the native-size test after braking and walking.
- **Simulation.** Repeated all four timed driving and flying legs on Pro in dry and wet settings at 20, 30, 60 and 120 Hz. All 32 runs finished or reached the transfer. These digital pilots steer or change altitude ten times per second, with surrounding traffic frozen for course comparison. Separate tests exercise moving vehicles and crossing warnings. A sweep of 296 walks with moving pedestrians reached all four hosts from both lanes at parking offsets from −54 m through +54 m in 3 m increments.
- **Model transfer.** The 11 compressed models total 4,552,666 bytes. The Roadster accounts for 183,711 bytes. Its wheels share one exported mesh. The cab uses two levels of detail. The original raw GLBs remain available for browsers that need the fallback.
- **Rendering.** At the six outer viewpoints below, the base city submitted approximately 67k–218k colour triangles in a portrait frustum. Each view added 830 or 1,660 triangles for the new walking routes. The counts exclude the avatar, player car, active event props, sky, interface and reflection pass. They do not measure GPU time. A sustained frame-rate and multitouch check on physical phones remains open.
- **Scope.** The city is a fictional 852 × 706 m street grid with four vehicle bridges and a repeating east–west river corridor. Only the Roadster is player-driven. Its steering, tyre grip and acceleration are tuned for the game. Records stay on this browser.

Run these from `world/` with Node 24 and installed dependencies. The scene command prints the two river views followed by Fulton, the east approach to Pier 47, the observation wheel, Burnham Field, Echo Pavilion and Columbus.

```sh
npm test
npm run build
node --experimental-strip-types art/measure-scene.ts --circuit --brief
```

With `npm run dev`, open [the relay camera fixture](../tests/relay-review.html) at `/tests/relay-review.html` to step through the transfer and delivery. H hides the controls. This fixture is excluded from the public build.

## Design references

The [Champion Island overview](https://doodles.google/doodle/doodle-champion-island-games-august-24/) informed the idea of finding specialists around a map. The Chicago hosts, dialogue, venues, trials and artwork were created for Dasura. [MultiGP course obstacles](https://www.multigp.com/multigp-drone-race-course-obstacles/) informed the change in height and opening shape between flight gates.

The [Roadster concept](https://www.tesla.com/roadster) and [Cybercab launch photos](https://www.caranddriver.com/photos/g62573940/tesla-robotaxi-gallery/) informed the body sections, cabin, wheels and lighting. See the [model reference log](../art/vehicle-references.json). The [kinematic steering example in Feedback Systems](https://www.cds.caltech.edu/~murray/books/AM08/pdf/fbs-public_03Aug19.pdf#page=105) informed the relationship between wheelbase, steering and turn radius in the [120 Hz driving code](../src/drive.ts).
