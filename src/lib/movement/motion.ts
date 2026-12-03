import { Euler, Matrix4, Quaternion, Vector3, MathUtils } from "three"
import { actors, jointNames, movementActors } from "./types.ts"
import type {
  Anchor,
  Contact,
  Diagnostic,
  Effector,
  JointName,
  MovementDocument,
  Pose,
  Quat,
  Sample,
  Vec3,
} from "./types.ts"
import { rig } from "./rig.ts"

const vector = (v: Vec3) => new Vector3(...v)
const quat = (q: Quat) => new Quaternion(...q)
const asQuat = (q: Quaternion) => q.normalize().toArray() as Quat
export const fromAngles = (degrees: Vec3): Quat =>
  asQuat(
    new Quaternion().setFromEuler(
      new Euler(...(degrees.map(MathUtils.degToRad) as Vec3), "XYZ"),
    ),
  )
export const toAngles = (rotation: Quat): Vec3 => {
  const e = new Euler().setFromQuaternion(quat(rotation), "XYZ")
  return [e.x, e.y, e.z].map(MathUtils.radToDeg) as Vec3
}
export function neutralPose(position: Vec3 = [0, 0.97, 0]): Pose {
  return {
    root: { position: [...position], rotation: [0, 0, 0, 1] },
    joints: Object.fromEntries(
      jointNames.map((name) => [name, [0, 0, 0, 1]]),
    ) as Pose["joints"],
    grips: { left: "open", right: "open" },
  }
}
export function poseFromAngles(
  position: Vec3,
  rootAngles: Vec3,
  joints: Partial<Record<JointName, Vec3>> = {},
): Pose {
  const pose = neutralPose(position)
  pose.root.rotation = fromAngles(rootAngles)
  for (const name of jointNames)
    if (joints[name]) pose.joints[name] = fromAngles(joints[name]!)
  return pose
}
export function rotateRootWorld(pose: Pose, degrees: Vec3): Pose {
  pose.root.rotation = asQuat(
    quat(fromAngles(degrees)).multiply(quat(pose.root.rotation)),
  )
  return pose
}
export interface JointWorld {
  position: Vector3
  rotation: Quaternion
}
export function forwardKinematics(pose: Pose): Record<JointName, JointWorld> {
  const world = {} as Record<JointName, JointWorld>
  for (const name of jointNames) {
    const def = rig.joints[name]
    const parent = def.parent
      ? world[def.parent]
      : {
          position: vector(pose.root.position),
          rotation: quat(pose.root.rotation),
        }
    world[name] = {
      position: vector(def.offset)
        .applyQuaternion(parent.rotation)
        .add(parent.position),
      rotation: parent.rotation.clone().multiply(quat(pose.joints[name])),
    }
  }
  return world
}
export function anchorPosition(
  pose: Pose,
  anchor: Pick<Anchor, "joint" | "offset">,
): Vec3 {
  const world = forwardKinematics(pose)[anchor.joint]
  return vector(anchor.offset)
    .applyQuaternion(world.rotation)
    .add(world.position)
    .toArray() as Vec3
}
export const durationOf = (move: MovementDocument) =>
  move.keyframes.at(-1)!.time

/** Two-bone solve. The authored bend plane is retained; no limb is stretched.
 * The wrist/ankle orientation stays authored so grip directions remain explicit. */
export function solveLimb(
  pose: Pose,
  effector: Effector,
  target: Vec3,
  offset: Vec3 = [0, 0, 0],
): boolean {
  const lower = rig.joints[effector].parent!
  const upper = rig.joints[lower].parent!
  const parent = rig.joints[upper].parent!
  const world = forwardKinematics(pose)
  const endRotation = world[effector].rotation.clone()
  const desiredEnd = vector(target).sub(
    vector(offset).applyQuaternion(endRotation),
  )
  const origin = world[upper].position
  const delta = desiredEnd.clone().sub(origin)
  const l1 = vector(rig.joints[lower].offset).length()
  const l2 = vector(rig.joints[effector].offset).length()
  const requestedDistance = delta.length()
  const distance = MathUtils.clamp(
    requestedDistance,
    Math.abs(l1 - l2) + 1e-5,
    l1 + l2 - 1e-5,
  )
  const direction =
    delta.lengthSq() < 1e-10 ? new Vector3(0, -1, 0) : delta.normalize()
  let bend = world[lower].position.clone().sub(origin)
  bend.addScaledVector(direction, -bend.dot(direction))
  const isArm = effector.endsWith("Wrist")
  if (bend.lengthSq() < 1e-8) {
    bend = new Vector3(0, 0, isArm ? 1 : -1).applyQuaternion(
      world[parent].rotation,
    )
    bend.addScaledVector(direction, -bend.dot(direction))
  }
  if (bend.lengthSq() < 1e-8) bend = new Vector3(1, 0, 0).cross(direction)
  bend.normalize()
  const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance)
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const elbow = origin
    .clone()
    .addScaledVector(direction, along)
    .addScaledVector(bend, height)
  const end = origin.clone().addScaledVector(direction, distance)
  const upperDirection = elbow.clone().sub(origin).normalize()
  const lowerDirection = end.clone().sub(elbow).normalize()
  const x = upperDirection
    .clone()
    .cross(lowerDirection)
    .normalize()
    .multiplyScalar(isArm ? -1 : 1)
  const y = upperDirection.clone().negate()
  const z = x.clone().cross(y).normalize()
  const upperRotation = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(x, y, z),
  )
  pose.joints[upper] = asQuat(
    world[parent].rotation.clone().invert().multiply(upperRotation),
  )
  const limits = rig.joints[upper]
  const angles = toAngles(pose.joints[upper])
  pose.joints[upper] = fromAngles(
    angles.map((v, i) =>
      MathUtils.clamp(v, limits.min[i], limits.max[i]),
    ) as Vec3,
  )
  const flexion = MathUtils.radToDeg(
    Math.acos(MathUtils.clamp(upperDirection.dot(lowerDirection), -1, 1)),
  )
  pose.joints[lower] = fromAngles([
    Math.min(160, flexion) * (isArm ? -1 : 1),
    0,
    0,
  ])
  const after = forwardKinematics(pose)
  const endLocal = asQuat(
    after[lower].rotation.clone().invert().multiply(endRotation),
  )
  const endLimits = rig.joints[effector]
  pose.joints[effector] = fromAngles(
    toAngles(endLocal).map((v, i) =>
      MathUtils.clamp(v, endLimits.min[i], endLimits.max[i]),
    ) as Vec3,
  )
  return (
    requestedDistance <= l1 + l2 + 0.005 &&
    requestedDistance >= Math.abs(l1 - l2) - 0.005
  )
}

export function contactTarget(poses: Sample["actors"], contact: Contact): Vec3 {
  return "point" in contact.target
    ? [...contact.target.point]
    : anchorPosition(poses[contact.target.actor], contact.target)
}
function diagnose(
  poses: Sample["actors"],
  contacts: Contact[],
  activeActors = actors,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = []
  for (const actor of activeActors) {
    const world = forwardKinematics(poses[actor])
    for (const name of jointNames) {
      const def = rig.joints[name]
      const angles = toAngles(poses[actor].joints[name])
      if (angles.some((v, i) => v < def.min[i] - 0.5 || v > def.max[i] + 0.5)) {
        diagnostics.push({
          code: "joint-limit",
          actor,
          joint: name,
          message: `${actor} ${name}: rotation outside the rig's joint limits.`,
        })
      }
      if (world[name].position.y < def.radius - 0.025) {
        diagnostics.push({
          code: "mat-penetration",
          actor,
          joint: name,
          message: `${actor} ${name}: below the mat surface.`,
        })
      }
    }
  }
  for (const contact of contacts.filter((c) => c.solve)) {
    const error = vector(
      anchorPosition(poses[contact.source.actor], contact.source),
    ).distanceTo(vector(contactTarget(poses, contact)))
    if (error > 0.025)
      diagnostics.push({
        code: "contact-drift",
        actor: contact.source.actor,
        joint: contact.source.joint,
        message: `${contact.label}: target missed by ${(error * 100).toFixed(1)} cm.`,
      })
  }
  return diagnostics
}

/** Deterministic sampling: seeking never depends on a previous animation frame. */
export function sampleMovement(
  move: MovementDocument,
  requestedTime: number,
  options: { solveContacts?: boolean } = {},
): Sample {
  const time = MathUtils.clamp(
    Number.isFinite(requestedTime) ? requestedTime : 0,
    0,
    durationOf(move),
  )
  let index = move.keyframes.findIndex((frame) => frame.time > time)
  if (index < 0) index = move.keyframes.length - 1
  const a = move.keyframes[Math.max(0, index - 1)]
  const b = move.keyframes[index]
  const t = b.time === a.time ? 0 : (time - a.time) / (b.time - a.time)
  const poses = {} as Sample["actors"]
  for (const actor of actors) {
    const pa = a.actors[actor],
      pb = b.actors[actor]
    poses[actor] = {
      root: {
        position: vector(pa.root.position)
          .lerp(vector(pb.root.position), t)
          .toArray() as Vec3,
        rotation: asQuat(
          quat(pa.root.rotation).slerp(quat(pb.root.rotation), t),
        ),
      },
      joints: Object.fromEntries(
        jointNames.map((name) => [
          name,
          asQuat(quat(pa.joints[name]).slerp(quat(pb.joints[name]), t)),
        ]),
      ) as Pose["joints"],
      grips: structuredClone(t < 1 ? pa.grips : pb.grips),
    }
  }
  const contacts = move.contacts.filter((c) => time >= c.start && time <= c.end)
  const unreachable = new Set<string>()
  if (options.solveContacts !== false) {
    // Snapshot targets at each bounded pass avoids dependence on render history.
    for (let pass = 0; pass < 3; pass++) {
      const targets = contacts.map((c) => contactTarget(poses, c))
      contacts.forEach((contact, i) => {
        if (
          contact.solve &&
          !solveLimb(
            poses[contact.source.actor],
            contact.source.joint as Effector,
            targets[i],
            contact.source.offset,
          )
        )
          unreachable.add(contact.id)
      })
    }
  }
  const diagnostics = diagnose(poses, contacts, movementActors(move))
  contacts
    .filter((c) => unreachable.has(c.id))
    .forEach((c) =>
      diagnostics.push({
        code: "unreachable-contact",
        actor: c.source.actor,
        joint: c.source.joint,
        message: `${c.label}: target outside limb reach.`,
      }),
    )
  const step =
    move.steps.find((s) => time >= s.start && time < s.end) ??
    move.steps.at(-1)!
  return {
    time,
    actors: poses,
    activeActors: movementActors(move),
    contacts,
    step,
    diagnostics,
  }
}
