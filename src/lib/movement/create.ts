import { neutralPose } from "./motion.ts"
import { parseMovement } from "./validation.ts"
import type { ActorID, MovementDocument, Pose } from "./types.ts"

export interface NewMovementOptions {
  id: string
  title: string
  kind: MovementDocument["kind"]
  actors: ActorID[]
  duration?: number
}

const poseFor = (actor: ActorID): Pose =>
  neutralPose([actor === "red" ? 0 : 1.2, 0.97, 0])

export function createMovementDocument({
  id,
  title,
  kind,
  actors,
  duration = 2,
}: NewMovementOptions): MovementDocument {
  const frameActors = () =>
    Object.fromEntries(
      actors.map((actor) => [actor, poseFor(actor)]),
    ) as MovementDocument["keyframes"][number]["actors"]

  return parseMovement({
    schemaVersion: 2,
    rigId: "humanoid-v1",
    id,
    title,
    description: "",
    kind,
    actors,
    tags: [],
    sources: [],
    steps: [
      {
        id: "step-1",
        title: "Set up",
        instruction: "Describe the first phase of the movement.",
        start: 0,
        end: duration,
      },
    ],
    keyframes: [
      { id: "frame-0", time: 0, actors: frameActors() },
      { id: "frame-1", time: duration, actors: frameActors() },
    ],
    contacts: [],
  })
}
