# Riverwalk art review

## Buildings

In the original Blender proof, the lower masonry floors had the same broad, uninterrupted dark panes as the glass tower. A visitor walking past had few details to judge their scale. The rebuilt brick and limestone street facades divide selected lower-floor bays into a fixed central pane and two narrower sashes. The frames sit 8 cm forward of the glazing in the original 24 m module. Two blind heights and a shaded recess break up the unlit room textures. The window proportions follow a distinctive local precedent. [Chicago Architecture Center, Chicago Window](https://www.architecture.org/online-resources/architecture-encyclopedia/chicago-window)

## Trees and riverbank

The earlier nature proof showed detached green sprays and most limbs joining at one point. The new trees fork at staggered heights. Each tree spray begins on a supporting branch, the trunk rings join at bends, and the elm's outer tips arch farther than the maple's. Wind bends the spray tips, with a stronger response in storm weather and zero displacement in reduced-motion mode. Elm branch habit follows the local collection. [Morton Arboretum, Elm Collection](https://mortonarb.org/explore/activities/explore-grounds/elm-collection/)

The previous quay repeated railings over a bare bank. Four planted floats now sit west of the bridge near foot traffic. The 408 blades use one static mesh with 816 triangles. The reference is the Jetty's planted platforms on the Chicago Riverwalk. [Sasaki, Chicago Riverwalk](https://www.sasaki.com/projects/chicago-riverwalk/)

## River

The old shader sent evenly spaced crests straight across the channel and placed every rain impact at the center of its grid cell. The new flow bends the crests across the channel, breaks up foam along the quay and scatters rain centers within their cells. Distant fine ripples fade as their projected frequency rises. The surface remains a shaded plane with a single planar reflection. [GPU Gems, Effective Water Simulation from Physical Models](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models)

## Verification

Rebuilt both GLBs and inspected the before/after Cycles proofs. Architecture is 1,519,932 bytes, with 3,912 triangles in the most detailed near model. Nature is 863,668 bytes. Architecture, nature, water, transit, delivery-drone and world tests pass, including the existing streamed geometry budgets, tunnel clearance, route clearance and bridge traversal. These measurements cover geometry, interactions and transfer size. Physical-phone frame timing still needs a device run.
