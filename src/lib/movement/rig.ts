import type { JointName, Vec3 } from "./types.ts"

export interface JointDefinition {
  parent: JointName | null
  offset: Vec3
  /** Rotation about local XYZ axes, in degrees relative to rest. */
  min: Vec3
  max: Vec3
  radius: number
}
const joint = (
  parent: JointName | null,
  offset: Vec3,
  radius: number,
  min: Vec3 = [-180, -180, -180],
  max: Vec3 = [180, 180, 180],
): JointDefinition => ({ parent, offset, min, max, radius })

/** Right-handed, metres, Y up, +Z facing forward, root at pelvis.
 * Arms hang down, legs extend down, all local rest rotations are identity.
 * +X is the figure's anatomical left; joint names never depend on camera. */
export const rig = {
  id: "humanoid-v1" as const,
  units: "metres",
  up: "+Y",
  forward: "+Z",
  quaternionOrder: "xyzw",
  eulerOrder: "XYZ",
  rest: "Standing, arms at sides, palms towards thighs; root at pelvis. Offsets are parent-local.",
  joints: {
    pelvis: joint(null, [0, 0, 0], 0.14, [-35, -55, -35], [35, 55, 35]),
    spine: joint("pelvis", [0, 0.13, 0], 0.13, [-40, -45, -40], [60, 45, 40]),
    chest: joint("spine", [0, 0.2, 0], 0.17, [-35, -55, -35], [45, 55, 35]),
    neck: joint("chest", [0, 0.17, 0], 0.052, [-45, -65, -45], [55, 65, 45]),
    head: joint("neck", [0, 0.12, 0], 0.095, [-35, -50, -30], [35, 50, 30]),
    leftShoulder: joint("chest", [0.21, 0.08, 0], 0.065),
    leftElbow: joint(
      "leftShoulder",
      [0, -0.28, 0],
      0.051,
      [-160, -5, -5],
      [0, 5, 5],
    ),
    leftWrist: joint(
      "leftElbow",
      [0, -0.26, 0],
      0.038,
      [-80, -100, -40],
      [80, 100, 40],
    ),
    rightShoulder: joint("chest", [-0.21, 0.08, 0], 0.065),
    rightElbow: joint(
      "rightShoulder",
      [0, -0.28, 0],
      0.051,
      [-160, -5, -5],
      [0, 5, 5],
    ),
    rightWrist: joint(
      "rightElbow",
      [0, -0.26, 0],
      0.038,
      [-80, -100, -40],
      [80, 100, 40],
    ),
    leftHip: joint(
      "pelvis",
      [0.105, -0.06, 0],
      0.09,
      [-155, -100, -70],
      [40, 100, 45],
    ),
    leftKnee: joint("leftHip", [0, -0.4, 0], 0.065, [0, -5, -5], [160, 5, 5]),
    leftAnkle: joint(
      "leftKnee",
      [0, -0.4, 0],
      0.045,
      [-60, -40, -30],
      [60, 40, 30],
    ),
    rightHip: joint(
      "pelvis",
      [-0.105, -0.06, 0],
      0.09,
      [-155, -100, -45],
      [40, 100, 70],
    ),
    rightKnee: joint("rightHip", [0, -0.4, 0], 0.065, [0, -5, -5], [160, 5, 5]),
    rightAnkle: joint(
      "rightKnee",
      [0, -0.4, 0],
      0.045,
      [-60, -40, -30],
      [60, 40, 30],
    ),
  } satisfies Record<JointName, JointDefinition>,
  anchors: {
    collar: { joint: "chest", offset: [0, 0.12, 0.1] },
    leftSleeve: { joint: "leftWrist", offset: [0, 0.055, 0] },
    rightSleeve: { joint: "rightWrist", offset: [0, 0.055, 0] },
    leftPalm: { joint: "leftWrist", offset: [0, -0.065, 0.025] },
    rightPalm: { joint: "rightWrist", offset: [0, -0.065, 0.025] },
  },
}

/** Same immutable geometry, retained for existing BJJ documents and endpoints. */
export const legacyRig = { ...rig, id: "bjj-humanoid-v1" as const }
