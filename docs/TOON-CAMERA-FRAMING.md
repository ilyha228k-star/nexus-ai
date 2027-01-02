# Toon falling-hat portrait composition

The actual r19 five-second benchmark was technically valid, but the original
wide hat scene had too much empty space: the character occupied about 35%
of picture height. The hat-only camera now centres the complete vertical action
arc and moves closer, retaining head/hat contact, floor, complete silhouette,
model choices, motion and palette. Wide and full shots remain distinct. The
bouncing-ball path/camera is unchanged (it needs lateral room).

`tests/toon-camera.unit.mjs` uses actual pinned Three.js for 72 combinations
of view, side, outfit, frame aspect and duration, sampling 101 points each.
Assertions cover projected actor size, complete rig and prop inside bounds,
hat-head attachment and floor contact. The tests validate framing and geometry,
not artistic quality or a real AI planner. The existing browser Toon tests and
actual MP4 render remain independent checks.

## Hybrid wave composition

The same actual benchmark showed the stationary illustrated street character
too far away. The wave shot now moves closer with gentle lateral camera
motion; the original walk camera/path, actor texture, scene objects and
materials are unchanged. Full/wide remain distinct. Pinned Three projection
tests cover every 101st sample across 48 combinations of scene, direction,
view, outfit and format, including the entire alpha plane and contact shadow.
The tests do not claim an artistic match to any protected reference.

The actual closer MP4 exposed a second visual issue: the hat was balanced
on the hair apex rather than seated. The brim is now an annular extrusion,
the crown is open underneath, and the landing point is lower. A real
Three.js geometry test checks hole-triangle clearance and that hair vertices
extend into the crown with radial clearance. The existing contact check uses
the new seat, not the old apex point. The wave also uses fixed-length 2D
upper/lower limbs and a continuously extending attached palm/fingers: the
gesture stays outside the facial silhouette, rather than hovering beside the
cheek. The original walking sprite and camera remain unchanged.
