import { createHash } from "node:crypto"
import { bjjMoves } from "./bjj"
import { parseMovement, serializeMovement } from "@/lib/movement/validation"
import { durationOf } from "@/lib/movement/motion"
import type { MovementDocument } from "@/lib/movement/types"
const documents = import.meta.glob(
  "../../.vault-content/Movements/*.movement",
  {
    eager: true,
    query: "?raw",
    import: "default",
  },
)
const guides = import.meta.glob("../../.vault-content/Movements/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
})
export const movements: MovementDocument[] = [
  ...Object.entries(documents).map(([path, value]) => {
    if (typeof value !== "string")
      throw new Error(`Movement file did not load as text: ${path}`)
    const movement = parseMovement(JSON.parse(value))
    if (path.split("/").at(-1) !== `${movement.id}.movement`)
      throw new Error(`Movement filename must match id: ${path}`)
    const guide = guides[path.replace(/\.movement$/, ".md")]
    if (typeof guide === "string")
      movement.documentation = {
        markdown: guide.replace(/^---\n[\s\S]*?\n---\n/, "").trim(),
      }
    return movement
  }),
  ...bjjMoves,
]
if (new Set(movements.map((m) => m.id)).size !== movements.length)
  throw new Error("Duplicate movement identifiers")
export const movementCatalog = movements.map((m) => ({
  id: m.id,
  title: m.title,
  description: m.description,
  kind: m.kind,
  tags: m.tags,
  url: `api/v1/movements/${m.id}.json`,
  ...(m.rigId === "bjj-humanoid-v1"
    ? { page: `../subjects/bjj/moves/${m.id}/` }
    : {}),
  sha256: createHash("sha256").update(serializeMovement(m)).digest("hex"),
  duration: durationOf(m),
  stepCount: m.steps.length,
}))
export function getMovement(id: string) {
  const movement = movements.find((m) => m.id === id)
  if (!movement) throw new Error(`Unknown movement: ${id}`)
  return movement
}
