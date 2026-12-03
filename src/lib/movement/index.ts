export * from "./types.ts"
export { rig, legacyRig } from "./rig.ts"
export * from "./motion.ts"
export {
  validateMovement,
  parseMovement,
  serializeMovement,
} from "./validation.ts"
export { movementSchema } from "./schema.ts"
export { createMovementDocument } from "./create.ts"
export type { NewMovementOptions } from "./create.ts"

/** Compatibility aliases for callers of the original library. */
export {
  parseMovement as parseMove,
  validateMovement as validateMove,
} from "./validation.ts"
export { sampleMovement as sampleMove } from "./motion.ts"
export type { MovementDocument as MoveDocument } from "./types.ts"
