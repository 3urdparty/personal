import { actors, jointNames, movementActors } from "./types.ts"
import type { MovementDocument } from "./types.ts"
import { neutralPose } from "./motion.ts"
import { rig } from "./rig.ts"

export interface ValidationResult {
  valid: boolean
  errors: string[]
}
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v)
const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v)
const vector = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every(finite)
const rotation = (v: unknown) =>
  vector(v, 4) && Math.abs(Math.hypot(...v) - 1) < 0.001
const slug = (v: unknown): v is string =>
  typeof v === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0

export function validateMovement(value: unknown): ValidationResult {
  const errors: string[] = []
  const check = (condition: unknown, message: string) => {
    if (!condition) errors.push(message)
  }
  if (!object(value))
    return { valid: false, errors: ["Move must be a JSON object."] }
  check(
    value.schemaVersion === 1 || value.schemaVersion === 2,
    "Unsupported schemaVersion; expected 1 or 2.",
  )
  check(
    value.rigId === (value.schemaVersion === 1 ? "bjj-humanoid-v1" : rig.id),
    "Unsupported rigId for document version.",
  )
  const activeActors =
    value.schemaVersion === 1
      ? actors
      : Array.isArray(value.actors)
        ? value.actors
        : []
  check(
    activeActors.length >= 1 &&
      activeActors.length <= 2 &&
      new Set(activeActors).size === activeActors.length &&
      activeActors.every((a) => actors.includes(a as never)),
    "actors must declare one or two unique performers (red, blue).",
  )
  check(slug(value.id), "id must be a lowercase hyphenated identifier.")
  check(text(value.title), "title is required.")
  check(typeof value.description === "string", "description must be text.")
  check(
    value.kind === "position" ||
      value.kind === "technique" ||
      (value.schemaVersion === 2 && value.kind === "exercise"),
    "kind must be position, technique, or exercise.",
  )
  check(
    Array.isArray(value.tags) && value.tags.every(text),
    "tags must be an array of strings.",
  )
  if (value.documentation !== undefined)
    check(
      object(value.documentation) &&
        typeof value.documentation.markdown === "string",
      "documentation must contain Markdown text.",
    )
  check(Array.isArray(value.sources), "sources must be an array.")
  if (Array.isArray(value.sources))
    for (const source of value.sources) {
      let validURL = false
      try {
        validURL =
          object(source) && new URL(String(source.url)).protocol === "https:"
      } catch {}
      check(
        object(source) && text(source.title) && validURL,
        "Every source needs a title and HTTPS URL.",
      )
    }
  const frames = Array.isArray(value.keyframes) ? value.keyframes : []
  check(
    frames.length >= 2 && frames.length <= 10000,
    "Provide between 2 and 10,000 keyframes.",
  )
  const ids = new Set<string>()
  let previousTime = -1
  for (const [index, frame] of frames.entries()) {
    const path = `keyframes[${index}]`
    if (!object(frame)) {
      errors.push(`${path} must be an object.`)
      continue
    }
    check(slug(frame.id) && !ids.has(frame.id), `${path}.id must be unique.`)
    if (typeof frame.id === "string") ids.add(frame.id)
    check(
      finite(frame.time) &&
        frame.time > previousTime &&
        (index !== 0 || frame.time === 0),
      `${path}.time must increase strictly, starting at 0.`,
    )
    if (finite(frame.time)) previousTime = frame.time
    if (!object(frame.actors)) {
      errors.push(`${path}.actors must contain every declared performer.`)
      continue
    }
    if (value.schemaVersion === 2)
      check(
        Object.keys(frame.actors).every((key) => actors.includes(key as never)),
        `${path}.actors contains an unknown performer.`,
      )
    for (const actor of activeActors as typeof actors) {
      const pose = frame.actors[actor]
      const prefix = `${path}.actors.${actor}`
      if (!object(pose)) {
        errors.push(`${prefix} is required.`)
        continue
      }
      check(
        object(pose.root) &&
          vector(pose.root.position, 3) &&
          rotation(pose.root.rotation),
        `${prefix}.root needs a finite position and normalized rotation.`,
      )
      check(
        object(pose.joints) &&
          Object.keys(pose.joints).length === jointNames.length &&
          jointNames.every((name) =>
            rotation((pose.joints as Record<string, unknown>)[name]),
          ),
        `${prefix}.joints must contain every rig joint as a normalized quaternion.`,
      )
      check(
        object(pose.grips) &&
          ["open", "closed"].includes(String(pose.grips.left)) &&
          ["open", "closed"].includes(String(pose.grips.right)),
        `${prefix}.grips must specify open or closed hands.`,
      )
    }
  }
  const duration =
    frames.length && object(frames.at(-1)) ? frames.at(-1)!.time : 0
  const anchor = (v: unknown) =>
    object(v) &&
    activeActors.includes(v.actor as never) &&
    jointNames.includes(v.joint as never) &&
    vector(v.offset, 3)
  const interval = (v: Record<string, unknown>, allowInstant = false) =>
    finite(v.start) &&
    finite(v.end) &&
    finite(duration) &&
    v.start >= 0 &&
    (allowInstant ? v.end >= v.start : v.end > v.start) &&
    v.end <= duration
  const steps = Array.isArray(value.steps) ? value.steps : []
  check(steps.length > 0, "At least one instructional step is required.")
  const stepIDs = new Set<string>()
  let previousEnd = 0
  for (const [i, step] of steps.entries()) {
    if (!object(step)) {
      errors.push(`steps[${i}] must be an object.`)
      continue
    }
    check(
      slug(step.id) && !stepIDs.has(step.id),
      `steps[${i}].id must be unique.`,
    )
    if (typeof step.id === "string") stepIDs.add(step.id)
    check(
      text(step.title) && text(step.instruction),
      `steps[${i}] needs a title and instruction.`,
    )
    check(
      interval(step) && step.start === previousEnd,
      `steps[${i}] must continue the timeline without gaps or overlaps.`,
    )
    if (finite(step.end)) previousEnd = step.end
  }
  check(
    previousEnd === duration,
    "Steps must cover the entire animation duration.",
  )
  check(Array.isArray(value.contacts), "contacts must be an array.")
  const contactIDs = new Set<string>()
  if (Array.isArray(value.contacts))
    for (const [i, contact] of value.contacts.entries()) {
      if (!object(contact)) {
        errors.push(`contacts[${i}] must be an object.`)
        continue
      }
      check(
        slug(contact.id) && !contactIDs.has(contact.id),
        `contacts[${i}].id must be unique.`,
      )
      if (typeof contact.id === "string") contactIDs.add(contact.id)
      check(
        text(contact.label) && interval(contact, true),
        `contacts[${i}] needs a label and a valid interval.`,
      )
      check(
        anchor(contact.source),
        `contacts[${i}].source must be an actor/joint/offset anchor.`,
      )
      check(
        anchor(contact.target) ||
          (object(contact.target) && vector(contact.target.point, 3)),
        `contacts[${i}].target must be an anchor or world point.`,
      )
      check(
        typeof contact.solve === "boolean",
        `contacts[${i}].solve must be boolean.`,
      )
      if (contact.solve && object(contact.source))
        check(
          ["leftWrist", "rightWrist", "leftAnkle", "rightAnkle"].includes(
            String(contact.source.joint),
          ),
          `contacts[${i}]: IK is supported only for wrists and ankles.`,
        )
    }
  return { valid: errors.length === 0, errors }
}
export function parseMovement(value: unknown): MovementDocument {
  const result = validateMovement(value)
  if (!result.valid) throw new Error(result.errors.join("\n"))
  const movement = structuredClone(value) as MovementDocument
  for (const frame of movement.keyframes)
    for (const actor of actors)
      frame.actors[actor] ??= neutralPose([actor === "red" ? 0 : 1.2, 0.97, 0])
  return movement
}

/** Export only the performers declared by a v2 document; keep legacy JSON intact. */
export function serializeMovement(movement: MovementDocument): string {
  const value = structuredClone(movement)
  if (value.schemaVersion === 2)
    for (const frame of value.keyframes)
      for (const actor of actors)
        if (!movementActors(value).includes(actor))
          delete (frame.actors as Partial<typeof frame.actors>)[actor]
  return JSON.stringify(value)
}
