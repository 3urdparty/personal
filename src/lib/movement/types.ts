export type Vec3 = [number, number, number]
/** Normalized quaternion, in x/y/z/w order. */
export type Quat = [number, number, number, number]
export type ActorID = "red" | "blue"
export const actors: ActorID[] = ["red", "blue"]
export const jointNames = [
  "pelvis",
  "spine",
  "chest",
  "neck",
  "head",
  "leftShoulder",
  "leftElbow",
  "leftWrist",
  "rightShoulder",
  "rightElbow",
  "rightWrist",
  "leftHip",
  "leftKnee",
  "leftAnkle",
  "rightHip",
  "rightKnee",
  "rightAnkle",
] as const
export type JointName = (typeof jointNames)[number]
export type Effector = "leftWrist" | "rightWrist" | "leftAnkle" | "rightAnkle"
export interface Pose {
  root: { position: Vec3; rotation: Quat }
  joints: Record<JointName, Quat>
  grips: { left: "open" | "closed"; right: "open" | "closed" }
}
export interface Anchor {
  actor: ActorID
  joint: JointName
  offset: Vec3
}
export interface Contact {
  id: string
  label: string
  start: number
  end: number
  source: Anchor
  target: Anchor | { point: Vec3 }
  /** Solve only limb end effectors. Other contacts are instructional markers. */
  solve: boolean
}
export interface Keyframe {
  id: string
  time: number
  actors: Record<ActorID, Pose>
}
export interface MovementStep {
  id: string
  title: string
  instruction: string
  start: number
  end: number
}
export interface MovementDocument {
  schemaVersion: 1 | 2
  rigId: "bjj-humanoid-v1" | "humanoid-v1"
  id: string
  title: string
  description: string
  kind: "position" | "technique" | "exercise"
  tags: string[]
  documentation?: { markdown: string }
  sources: { title: string; url: string }[]
  steps: MovementStep[]
  /** Active performers; legacy v1 documents have both red and blue. */
  actors?: ActorID[]
  keyframes: Keyframe[]
  contacts: Contact[]
}
export interface Diagnostic {
  code:
    "unreachable-contact" | "contact-drift" | "joint-limit" | "mat-penetration"
  actor: ActorID
  joint: JointName
  message: string
}
export interface Sample {
  activeActors: ActorID[]
  time: number
  actors: Record<ActorID, Pose>
  contacts: Contact[]
  step: MovementStep
  diagnostics: Diagnostic[]
}
export interface CatalogEntry {
  id: string
  title: string
  description: string
  kind: MovementDocument["kind"]
  tags: string[]
  url: string
  page?: string
  sha256: string
  duration: number
  stepCount: number
}

/** In-memory frames keep a pose slot per color; serialized v2 files contain active performers only. */
export const movementActors = (
  movement: Pick<MovementDocument, "actors" | "schemaVersion">,
): ActorID[] =>
  movement.schemaVersion === 2 ? (movement.actors ?? actors) : actors
