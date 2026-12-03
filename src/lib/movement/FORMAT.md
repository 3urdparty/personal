# MovementDocument format

New `MovementDocument` files use `schemaVersion: 2`, `rigId: "humanoid-v1"`, and an explicit `actors` array: `["red"]` for an individual exercise, or `["red", "blue"]` for a partner movement. Each serialized keyframe contains the full pose of every declared performer. `kind` is `exercise`, `position`, or `technique`; tags are unrestricted strings such as `bodyweight`, `strength`, `gi`, or `no-gi`.

Legacy version 1 documents retain `rigId: "bjj-humanoid-v1"`, two performers, and the original `position`/`technique` categories. The rig geometry is identical and frozen; existing BJJ files and URLs remain readable without rewriting them. `MoveDocument` and the old validation/sampling function names are deprecated aliases.

JSON files are self-contained. All times are seconds; positions are metres in a right-handed coordinate system, with Y up and +Z forward in the rest pose. Anatomical left/right never depend on the camera.

The root is the pelvis. A pose contains `root.position`, `root.rotation`, `joints`, and `grips`. Each named joint has a parent-local quaternion relative to the documented rest pose, in normalized `[x,y,z,w]` order. Joint offsets, hierarchy, limits, and named collar/sleeve/palm anchors are published in the rig endpoint. The rest pose stands upright with arms down. Angles in the editor use local XYZ Euler degrees; the JSON and interpolation use quaternions to avoid angle-wrap artifacts.

```ts
import {
  poseFromAngles,
  parseMovement,
  sampleMovement,
} from "@/lib/movement/index"
import { createViewer } from "@/lib/movement/viewer"
import "@/lib/movement/style.css"

const pose = poseFromAngles([0, 0.97, 0], [0, 0, 0], {
  leftShoulder: [-45, 0, 20],
  leftElbow: [-100, 0, 0],
})
const movement = parseMovement(
  await fetch("api/v1/movements/push-up.json").then((r) => r.json()),
)
const snapshot = sampleMovement(movement, 4.5) // Pure, deterministic, independent of previous frames.
const viewer = createViewer(container)
viewer.load(movement)
viewer.seek(4.5)
viewer.play()
// viewer.pause(), setSpeed(.5), setLoop(true), setView('top'), setTransparency(.4)
viewer.dispose() // Stop RAF and free listeners, geometry, materials, and WebGL context.
```

Keyframes start at time 0 and increase strictly. Instructional steps partition the entire timeline without gaps or overlaps. Include intermediate keyframes to describe arcs, direction changes, and rolls; two endpoint poses do not specify a collision-free path. Duplicate a pose at a later timestamp to create a hold. Rotations use SLERP and positions interpolate linearly between adjacent frames.

A contact has `id`, `label`, `start`, `end`, `source`, `target`, and `solve`. Its source is `{actor, joint, offset}`; the target is another such anchor or `{point: [x,y,z]}` in world space. Offsets use the joint's local frame. Contacts are active at both interval boundaries. `solve: true` is supported for wrists/ankles, using bounded two-bone IK and the authored bend plane; other contacts are visual instructional markers. For handoffs, avoid simultaneous competing solved contacts on the same effector. Sampling reports reach failures, contact drift over 2.5 cm, joint-limit violations, and joint centres/radii penetrating the mat. These diagnostics are authoring aids, not a force or collision simulation.

Call `validateMovement` before accepting an imported or downloaded document. `parseMovement` validates, clones, and normalizes it for the editor: internally both color slots exist, with an unused neutral pose for inactive performers. `sampleMovement().activeActors` tells a consumer which performers to render. Call `serializeMovement` when exporting; it removes inactive slots from version 2 files. A single-person exercise therefore never acquires a visible opponent through export/reimport.

Optional `documentation: { markdown: string }` carries written instructions with the animation. The website compiles the matching `content/Movements/{id}.md` guide into published JSON at build time. The `.movement` pose file and editable Markdown remain separate source files. Notes and keyframes are downloaded and cached together in Workouts.

The generic catalogue uses `schemaVersion: 2`, `rigId: "humanoid-v1"`, and a `movements` array. Entry URLs are relative to the library root `/movements/`, not to the catalogue file itself. Each `sha256` hashes the exact published JSON bytes. The document's own schema/rig pair determines its format; the combined catalogue can contain both legacy and current documents. Unsupported documents must never replace the last valid cached copy.
