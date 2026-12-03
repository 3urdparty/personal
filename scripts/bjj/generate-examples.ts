/** Reproducible authoring source for the seven committed JSON examples.
 * Editing/exporting the JSON directly is supported; this script is never run by builds. */
import { mkdir, writeFile } from "node:fs/promises"
import { resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"
import {
  anchorPosition,
  contactTarget,
  forwardKinematics,
  fromAngles,
  jointNames,
  parseMovement,
  poseFromAngles,
  rig,
  rotateRootWorld,
  sampleMovement,
  solveLimb,
  toAngles,
} from "../../src/lib/movement/index.ts"
import type {
  ActorID,
  Contact,
  Effector,
  JointName,
  MovementDocument,
  Pose,
  Vec3,
} from "../../src/lib/movement/types.ts"

type Pair = Record<ActorID, Pose>
const copy = <T>(v: T): T => structuredClone(v)
const source = {
  title: "Stephan Kesting — A Roadmap for Brazilian Jiu-jitsu",
  url: "https://www.grapplearts.com/wp-content/uploads/2018/03/Roadmap-for-BJJ-1.5-1.pdf",
}
const noGiSource = {
  title: "Stephan Kesting — No-Gi Scissor Sweeping",
  url: "https://www.grapplearts.com/no-gi-scissor-sweeping/",
}
const scissorSource = {
  title: "Stephan Kesting — Scissor sweep setup and arm control",
  url: "https://www.grapplearts.com/technique-3-scissor-sweep-to-omoplata/",
}
function target(p: Pose, joint: Effector, point: Vec3) {
  solveLimb(p, joint, point)
}
function liftAboveMat(p: Pose) {
  const world = forwardKinematics(p)
  let low = 0
  for (const [joint, transform] of Object.entries(world))
    low = Math.min(
      low,
      transform.position.y - rig.joints[joint as JointName].radius,
    )
  if (low < 0) p.root.position[1] -= low
  return p
}
function bottom(planted = true): Pose {
  const p = poseFromAngles([0, 0.2, 0], [-90, 0, 0], {
    leftShoulder: [-30, 0, 15],
    rightShoulder: [-30, 0, -15],
    leftElbow: [-105, 0, 0],
    rightElbow: [-105, 0, 0],
    leftHip: [-25, 0, 12],
    rightHip: [-25, 0, -12],
    leftKnee: [75, 0, 0],
    rightKnee: [75, 0, 0],
  })
  if (planted) {
    target(p, "leftAnkle", [0.19, 0.07, 0.63])
    target(p, "rightAnkle", [-0.19, 0.07, 0.63])
  }
  return liftAboveMat(p)
}
function kneeling(z = 0.42, width = 25, y = 0.52): Pose {
  const p = poseFromAngles([0, y, z], [0, 180, 0], {
    spine: [20, 0, 0],
    chest: [10, 0, 0],
    leftHip: [-22, 0, width],
    rightHip: [-22, 0, -width],
    leftKnee: [112, 0, 0],
    rightKnee: [112, 0, 0],
    leftShoulder: [-50, 0, 10],
    rightShoulder: [-50, 0, -10],
    leftElbow: [-65, 0, 0],
    rightElbow: [-65, 0, 0],
  })
  return liftAboveMat(p)
}
function guard(): Pair {
  const red = bottom(false),
    blue = kneeling()
  red.joints.spine = fromAngles([20, 0, 0])
  red.joints.chest = fromAngles([10, 0, 0])
  red.joints.leftHip = fromAngles([-65, 0, 40])
  red.joints.rightHip = fromAngles([-65, 0, -40])
  red.joints.leftKnee = fromAngles([85, 0, 0])
  red.joints.rightKnee = fromAngles([85, 0, 0])
  target(red, "leftAnkle", [-0.04, 0.55, 0.62])
  target(red, "rightAnkle", [0.04, 0.57, 0.64])
  target(blue, "leftWrist", [-0.17, 0.43, 0.05])
  target(blue, "rightWrist", [0.17, 0.43, 0.05])
  target(red, "leftWrist", [0.18, 0.47, -0.03])
  target(red, "rightWrist", [-0.18, 0.47, -0.03])
  return { red: liftAboveMat(red), blue: liftAboveMat(blue) }
}
function mount(top: ActorID = "blue"): Pair {
  const lower = bottom(),
    upper = kneeling(-0.08, 38, 0.46)
  upper.joints.spine = fromAngles([45, 0, 0])
  upper.joints.chest = fromAngles([15, 0, 0])
  target(upper, "leftWrist", [-0.23, 0.32, -0.34])
  target(upper, "rightWrist", [0.23, 0.32, -0.34])
  liftAboveMat(upper)
  return top === "blue"
    ? { red: lower, blue: upper }
    : { red: upper, blue: lower }
}
function sideControl(): Pair {
  const red = bottom()
  const blue = poseFromAngles([0.56, 0.35, -0.31], [90, 0, 90], {
    leftHip: [-25, 0, 35],
    rightHip: [-25, 0, -35],
    leftKnee: [110, 0, 0],
    rightKnee: [110, 0, 0],
    leftShoulder: [-40, 0, 55],
    rightShoulder: [-60, 0, -40],
    leftElbow: [-100, 0, 0],
    rightElbow: [-85, 0, 0],
  })
  target(blue, "leftAnkle", [1.01, 0.08, 0.05])
  target(blue, "rightAnkle", [0.95, 0.08, -0.75])
  target(blue, "leftWrist", [-0.13, 0.2, -0.68])
  target(blue, "rightWrist", [0.13, 0.21, 0.03])
  target(red, "leftWrist", [0.15, 0.43, -0.32])
  target(red, "rightWrist", [0.1, 0.39, -0.63])
  return { red: liftAboveMat(red), blue: liftAboveMat(blue) }
}
function rotateWorld(p: Pose, degrees: number) {
  return rotateRootWorld(p, [0, 0, degrees])
}
const anchor = (
  actor: ActorID,
  joint: JointName,
  offset: Vec3 = [0, 0, 0],
) => ({ actor, joint, offset })
function marker(
  id: string,
  label: string,
  start: number,
  end: number,
  source: Contact["source"],
  target: Contact["target"],
  solve = false,
): Contact {
  return { id, label, start, end, source, target, solve }
}
function document(
  id: string,
  title: string,
  description: string,
  tags: string[],
  states: Pair[],
  instructions: [string, string][],
  contacts: Contact[] = [],
  sources = [source],
): MovementDocument {
  const keyframes = states.map((pair, i) => ({
    id: `frame-${i}`,
    time: i * 2,
    actors: pair,
  }))
  // A finishing hold lets the learner inspect the endpoint before looping.
  keyframes.push({
    id: `frame-${states.length}`,
    time: states.length * 2,
    actors: copy(states.at(-1)!),
  })
  const move: MovementDocument = {
    schemaVersion: 1,
    rigId: rig.id,
    id,
    title,
    description,
    kind: states.length === 1 ? "position" : "technique",
    tags,
    sources,
    keyframes,
    steps: instructions.map(([title, instruction], i) => ({
      id: `step-${i}`,
      title,
      instruction,
      start: i * 2,
      end: (i + 1) * 2,
    })),
    contacts,
  }
  parseMovement(move)
  return move
}
const examples: MovementDocument[] = []
examples.push(
  document(
    "closed-guard",
    "Closed guard",
    "Blue kneels inside red’s closed legs. Study the relationship between posture, hip connection, and inside hand position.",
    ["position", "guard", "gi", "no-gi"],
    [guard()],
    [
      [
        "Closed guard",
        "Red is on the bottom with the legs closed behind blue’s waist. Blue keeps a stable kneeling base. Rotate the camera to see how the knees flank the torso and the feet overlap behind it.",
      ],
    ],
    [
      marker(
        "ankle-cross",
        "Feet crossed behind the waist",
        0,
        2,
        anchor("red", "leftAnkle"),
        anchor("red", "rightAnkle"),
      ),
    ],
  ),
)
examples.push(
  document(
    "mount",
    "Mount",
    "Blue controls from above with knees outside red’s torso; red keeps defensive frames close.",
    ["position", "mount", "gi", "no-gi"],
    [mount()],
    [
      [
        "Mount",
        "Blue straddles red’s torso with knees on either side. Red keeps elbows close and hands between the bodies. Compare the front and top views to see the base and inside position.",
      ],
    ],
    [
      marker(
        "hip-control",
        "Top hips over bottom torso",
        0,
        2,
        anchor("blue", "pelvis", [0, -0.08, 0]),
        anchor("red", "spine"),
      ),
    ],
  ),
)
examples.push(
  document(
    "side-control",
    "Side control",
    "Blue’s torso crosses red’s upper body. Red frames at the shoulder and hip while protecting the inside space.",
    ["position", "side-control", "gi", "no-gi"],
    [sideControl()],
    [
      [
        "Side control",
        "Blue is perpendicular to red, connecting chest to chest with a wide base. Red’s forearms create frames rather than pushing with straight arms. Inspect from above and from the side.",
      ],
    ],
    [
      marker(
        "cross-body",
        "Cross-body chest connection",
        0,
        2,
        anchor("blue", "chest", [0, 0, 0.11]),
        anchor("red", "chest", [0, 0, 0.11]),
      ),
    ],
  ),
)
for (const style of ["gi", "no-gi"]) {
  const setup = guard()
  setup.blue.root.position[2] = 0.28
  if (style === "no-gi") setup.red.root.position[2] = 0.08
  setup.red.joints.spine = fromAngles([30, 0, 0])
  setup.red.joints.chest = fromAngles([15, 0, 0])
  setup.blue.joints.spine = fromAngles([55, 0, 0])
  setup.blue.joints.chest = fromAngles([10, 0, 0])
  const control = copy(setup)
  control.red.grips = { left: "closed", right: "closed" }
  const angle = copy(control)
  angle.red.root.position = [0.08, 0.25, 0.05]
  rotateWorld(angle.red, 25)
  target(angle.red, "leftAnkle", [-0.12, 0.63, 0.21])
  target(angle.red, "rightAnkle", [-0.5, 0.09, 0.6])
  angle.blue.root.position = [-0.03, 0.5, 0.28]
  const sweep = copy(angle)
  rotateWorld(sweep.blue, 55)
  sweep.blue.root.position = [-0.36, 0.44, 0.22]
  sweep.red.root.position = [-0.2, 0.3, 0.12]
  rotateWorld(sweep.red, 30)
  target(sweep.red, "leftAnkle", [-0.32, 0.53, 0.25])
  target(sweep.red, "rightAnkle", [-0.2, 0.11, 0.56])
  const follow = mount("red")
  follow.red.root.position = [-0.18, 0.5, -0.07]
  follow.red.root.rotation = fromAngles([-35, 180, -30])
  rotateWorld(follow.blue, 55)
  follow.blue.root.position = [-0.3, 0.27, 0.06]
  const finish = mount("red")
  const collarTarget =
    style === "gi"
      ? anchor("blue", "chest", [0.02, 0.12, 0.1])
      : anchor("blue", "neck", [0.02, 0.03, 0.045])
  const grips = [
    marker(
      "head-control",
      style === "gi" ? "Cross-collar grip" : "Collar tie behind the neck",
      0,
      6,
      anchor("red", "leftWrist"),
      collarTarget,
      true,
    ),
    marker(
      "arm-control",
      style === "gi"
        ? "Sleeve control — deny the post"
        : "Wrist control — deny the post",
      0,
      6,
      anchor("red", "rightWrist"),
      anchor("blue", "leftWrist", [0, 0.04, 0]),
      true,
    ),
  ]
  for (const pair of [setup, control, angle, sweep]) {
    liftAboveMat(pair.red)
    liftAboveMat(pair.blue)
    target(pair.red, "leftWrist", anchorPosition(pair.blue, collarTarget))
    target(
      pair.red,
      "rightWrist",
      anchorPosition(pair.blue, { joint: "leftWrist", offset: [0, 0.04, 0] }),
    )
  }
  const states = [setup, control, angle, sweep, follow, finish].map((pair) => ({
    red: liftAboveMat(pair.red),
    blue: liftAboveMat(pair.blue),
  }))
  examples.push(
    document(
      `scissor-sweep-${style}`,
      `Scissor sweep · ${style === "gi" ? "gi" : "no-gi"}`,
      `A keyframed study of opening closed guard, creating an angle, removing a post, and following the sweep into mount. ${style === "gi" ? "Gold markers identify collar and sleeve grips." : "The no-gi variant uses a collar tie and wrist control; retaining this control is more difficult without cloth grips."}`,
      ["sweep", "closed-guard", "mount", style],
      states,
      [
        [
          "Establish control",
          style === "gi"
            ? "Red controls blue’s collar and same-side sleeve. Keep the sleeve controlled so blue cannot post on the sweep side."
            : "Red uses a collar tie and controls blue’s wrist. Keep the head and posting arm connected before opening the legs.",
        ],
        [
          "Draw the weight forward",
          "Pull blue’s posture towards red. The sweep depends on moving weight off the heels; opening the legs alone does not create the sweep.",
        ],
        [
          "Create the angle",
          "Open the ankles and shift the hips. Place one shin across blue’s torso and lower the other leg beside blue’s knee. Inspect the top view for the two distinct leg lines.",
        ],
        [
          "Scissor and turn",
          "Continue the upper-body pull while the lower leg removes the knee’s support and the high shin guides the torso across. The arm on the falling side stays controlled.",
        ],
        [
          "Follow the rotation",
          "Red follows blue’s falling hips instead of staying flat. Intermediate frames show the change from side-lying to coming on top.",
        ],
        [
          "Settle into mount",
          "Red comes over the hips and establishes mount. Widen the base and settle before releasing the grips.",
        ],
      ],
      grips,
      style === "gi" ? [source, scissorSource] : [source, noGiSource],
    ),
  )
}
{
  const start = mount(),
    trap = copy(start)
  target(
    trap.red,
    "leftWrist",
    anchorPosition(trap.blue, { joint: "rightWrist", offset: [0, 0, 0] }),
  )
  trap.red.grips.left = "closed"
  target(
    trap.red,
    "rightWrist",
    anchorPosition(trap.blue, { joint: "rightElbow", offset: [0, -0.04, 0] }),
  )
  trap.red.grips.right = "closed"
  target(trap.red, "leftAnkle", [0.32, 0.1, 0.12])
  const bridge = copy(trap)
  bridge.red.root.position = [0, 0.38, -0.03]
  bridge.red.root.rotation = fromAngles([-114, 0, 0])
  target(bridge.red, "rightAnkle", [-0.2, 0.07, 0.62])
  target(bridge.red, "leftAnkle", [0.32, 0.1, 0.12])
  bridge.blue.root.position = [-0.07, 0.64, -0.12]
  bridge.blue.joints.spine = fromAngles([60, 0, 0])
  const turn = copy(bridge)
  rotateWorld(turn.red, 65)
  turn.red.root.position = [-0.24, 0.37, 0]
  rotateWorld(turn.blue, 70)
  turn.blue.root.position = [-0.48, 0.4, -0.07]
  const finish = guard()
  const final: Pair = { red: finish.blue, blue: finish.red }
  const over = copy(final)
  over.red.root.position = [-0.23, 0.51, 0.3]
  rotateWorld(over.red, -30)
  over.blue.root.position = [-0.2, 0.25, 0]
  rotateWorld(over.blue, 35)
  examples.push(
    document(
      "bridge-and-roll",
      "Bridge-and-roll escape",
      "From bottom mount, trap the arm and foot on one side, bridge over that shoulder, and finish on top inside guard.",
      ["escape", "mount", "guard", "gi", "no-gi"],
      [start, trap, bridge, turn, over, final].map((pair) => ({
        red: liftAboveMat(pair.red),
        blue: liftAboveMat(pair.blue),
      })),
      [
        [
          "Protect the inside",
          "Red starts under blue’s mount with the elbows close. Choose one side to trap rather than trying to lift blue straight upward.",
        ],
        [
          "Trap arm and foot",
          "Control blue’s arm on the chosen side and block the foot on that same side. Blue should be unable to post the hand or widen the trapped foot.",
        ],
        [
          "Bridge first",
          "With a planted base, lift the hips and direct blue’s weight towards the trapped shoulder. The shoulder stays the pivot; the hips supply the lift.",
        ],
        [
          "Roll over the shoulder",
          "Turn towards the trapped side while maintaining the arm control. Follow the authored rolling path with the side camera to see the changing relationship of the hips.",
        ],
        [
          "Come on top",
          "Continue the rotation and bring the knees under the hips. Keep the base controlled as blue lands on the back.",
        ],
        [
          "Stabilize in guard",
          "Red is now on top inside blue’s guard. Re-establish posture and hand position; escaping mount does not mean the guard has been passed.",
        ],
      ],
      [
        marker(
          "trapped-arm",
          "Trap the posting arm",
          2,
          6,
          anchor("red", "leftWrist"),
          anchor("blue", "rightWrist"),
          true,
        ),
        marker(
          "blocked-foot",
          "Block the same-side foot",
          2,
          6,
          anchor("red", "leftAnkle"),
          anchor("blue", "rightAnkle"),
        ),
      ],
    ),
  )
}
{
  const start = mount(),
    frame = copy(start)
  target(frame.red, "leftWrist", [0.27, 0.36, -0.03])
  target(frame.red, "rightWrist", [0.16, 0.36, -0.2])
  const shrimp = copy(frame)
  shrimp.red.root.position = [-0.22, 0.29, 0.1]
  rotateWorld(shrimp.red, -45)
  shrimp.red.joints.leftHip = fromAngles([-110, 0, 15])
  shrimp.red.joints.leftKnee = fromAngles([115, 0, 0])
  const half = copy(shrimp)
  half.red.root.position = [-0.14, 0.26, 0.12]
  rotateWorld(half.red, 20)
  target(half.red, "leftAnkle", [0.1, 0.14, 0.46])
  target(half.red, "rightAnkle", [-0.05, 0.18, 0.52])
  half.blue.root.position = [0.1, 0.49, 0.24]
  const second = copy(half)
  second.red.root.position = [0.12, 0.27, 0.05]
  second.red.root.rotation = fromAngles([-90, 0, 0])
  second.blue.root.position = [0, 0.52, 0.38]
  target(second.red, "rightAnkle", [0.08, 0.48, 0.5])
  const final = guard()
  examples.push(
    document(
      "knee-elbow-escape",
      "Knee-elbow mount escape",
      "Make a frame, move the hips, connect knee to elbow, recover half guard, and then replace the second leg.",
      ["escape", "mount", "guard", "gi", "no-gi"],
      [start, frame, shrimp, half, second, final].map((pair) => ({
        red: liftAboveMat(pair.red),
        blue: liftAboveMat(pair.blue),
      })),
      [
        [
          "Keep elbows inside",
          "Red protects the inside space under mount and keeps the feet available for a hip escape.",
        ],
        [
          "Frame at the hip",
          "Place a forearm against blue’s hip and knee line. Use a structural frame with bent arms, keeping the elbow close to red’s side.",
        ],
        [
          "Move the hips away",
          "Turn onto the side and shift the hips away from blue’s knee. The hips move; the frame maintains the space. Draw the near knee towards the elbow.",
        ],
        [
          "Recover half guard",
          "Thread the near knee inside and catch one of blue’s legs. Establish this intermediate half-guard position before freeing the other side.",
        ],
        [
          "Replace the second knee",
          "Adjust the hips again, keep the upper-body frame, and bring the second knee between the bodies.",
        ],
        [
          "Recover guard",
          "Square the hips and re-establish guard with both legs in front of or around blue. Check the inside knee position from the top camera.",
        ],
      ],
      [
        marker(
          "hip-frame",
          "Frame at the hip",
          2,
          5,
          anchor("red", "leftWrist"),
          anchor("blue", "leftHip", [0, 0, 0.05]),
          true,
        ),
        marker(
          "knee-elbow",
          "Bring knee towards elbow",
          4,
          8,
          anchor("red", "leftKnee"),
          anchor("red", "leftElbow"),
        ),
      ],
    ),
  )
}
const outputIndex = process.argv.indexOf("--out-dir")
const outputDirectory =
  outputIndex >= 0 ? process.argv[outputIndex + 1] : undefined
if (!outputDirectory || process.argv.includes("--help")) {
  console.log(
    "Usage: bun run generate:bjj:examples --out-dir <directory>\nGenerates seven starter studies into the chosen directory. Published JSON is never replaced unless you explicitly choose content/Wiki/BJJ/moves.",
  )
  process.exit(process.argv.includes("--help") ? 0 : 1)
}
const directory = pathToFileURL(resolve(outputDirectory) + sep)
await mkdir(directory, { recursive: true })
function bakeTeachingPath(move: MovementDocument): MovementDocument {
  if (move.kind === "position") return move
  // Anatomical waypoints disambiguate rotations larger than a half turn. A hip
  // must flex through its allowed range rather than taking SLERP's shorter arc
  // backwards through the mat. Playback still uses quaternion interpolation.
  const waypoints = copy(move)
  for (let i = 0; i < move.keyframes.length - 1; i++) {
    const a = move.keyframes[i],
      b = move.keyframes[i + 1],
      time = (a.time + b.time) / 2
    const middle = sampleMovement(move, time, { solveContacts: false }).actors
    for (const actor of ["red", "blue"] as const)
      for (const joint of jointNames) {
        const start = toAngles(a.actors[actor].joints[joint]),
          end = toAngles(b.actors[actor].joints[joint])
        middle[actor].joints[joint] = fromAngles(
          start.map((v, j) => (v + end[j]) / 2) as Vec3,
        )
      }
    waypoints.keyframes.push({ id: `waypoint-${i}`, time, actors: middle })
  }
  waypoints.keyframes.sort((a, b) => a.time - b.time)
  const baked = copy(move)
  baked.keyframes = []
  for (let time = 0; time <= move.keyframes.at(-1)!.time; time += 0.25) {
    const sample = sampleMovement(waypoints, time, { solveContacts: false })
    for (const actor of ["red", "blue"] as const) {
      for (const joint of jointNames) {
        const limits = rig.joints[joint],
          angles = toAngles(sample.actors[actor].joints[joint])
        sample.actors[actor].joints[joint] = fromAngles(
          angles.map((v, i) =>
            Math.max(limits.min[i], Math.min(limits.max[i], v)),
          ) as Vec3,
        )
      }
      liftAboveMat(sample.actors[actor])
    }
    for (const contact of sample.contacts.filter(
      (c) => c.solve && "actor" in c.target && c.target.joint.endsWith("Wrist"),
    )) {
      if (!("actor" in contact.target)) continue
      // The controlled posting arm follows the pull instead of forcing the
      // bottom person's arm to stretch beyond its fixed segment lengths.
      const shoulder = contact.source.joint.startsWith("left")
        ? "leftShoulder"
        : "rightShoulder"
      const origin = forwardKinematics(sample.actors[contact.source.actor])[
        shoulder
      ].position.toArray()
      const target = contactTarget(sample.actors, contact),
        distance = Math.hypot(...target.map((v, i) => v - origin[i]))
      if (distance > 0.53) {
        const hand = anchorPosition(sample.actors[contact.target.actor], {
          joint: contact.target.joint,
          offset: [0, 0, 0],
        })
        const goal = target.map(
          (v, i) => origin[i] + ((v - origin[i]) * 0.515) / distance,
        ) as Vec3
        solveLimb(
          sample.actors[contact.target.actor],
          contact.target.joint as Effector,
          hand.map((v, i) => v + goal[i] - target[i]) as Vec3,
        )
      }
    }
    for (let pass = 0; pass < 3; pass++)
      for (const contact of sample.contacts.filter((c) => c.solve)) {
        solveLimb(
          sample.actors[contact.source.actor],
          contact.source.joint as Effector,
          contactTarget(sample.actors, contact),
          contact.source.offset,
        )
      }
    for (const actor of ["red", "blue"] as const)
      liftAboveMat(sample.actors[actor])
    baked.keyframes.push({
      id: `frame-${baked.keyframes.length}`,
      time,
      actors: sample.actors,
    })
  }
  return baked
}
for (const example of examples) {
  const rounded = JSON.parse(
    JSON.stringify(bakeTeachingPath(example), (_key, value) =>
      typeof value === "number" ? Number(value.toFixed(7)) : value,
    ),
  )
  parseMovement(rounded)
  await writeFile(
    new URL(`${example.id}.movement`, directory),
    JSON.stringify(rounded, null, 2) + "\n",
  )
}
console.log(
  `Wrote ${examples.length} reproducible illustrative move documents.`,
)
