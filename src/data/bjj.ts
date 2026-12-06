import { createHash } from "node:crypto"
import { durationOf, parseMovement } from "@/lib/movement/index"
import type { CatalogEntry, MovementDocument } from "@/lib/movement/types"

const documents = import.meta.glob(
  "../../.vault-content/Wiki/BJJ/moves/*.movement",
  {
    eager: true,
    query: "?raw",
    import: "default",
  },
)

export const bjjMoves: MovementDocument[] = Object.entries(documents)
  .map(([path, value]) => {
    if (typeof value !== "string")
      throw new Error(`BJJ movement did not load as text: ${path}`)
    const move = parseMovement(JSON.parse(value))
    if (path.split("/").at(-1) !== `${move.id}.movement`) {
      throw new Error(`BJJ filename must match move id: ${path}`)
    }
    return move
  })
  .sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title),
  )

if (new Set(bjjMoves.map((move) => move.id)).size !== bjjMoves.length) {
  throw new Error("Duplicate BJJ move identifiers")
}

export const bjjCatalog: CatalogEntry[] = bjjMoves.map((move) => ({
  id: move.id,
  title: move.title,
  description: move.description,
  kind: move.kind,
  tags: move.tags,
  url: `api/v1/moves/${move.id}.json`,
  page: `moves/${move.id}/`,
  sha256: createHash("sha256").update(JSON.stringify(move)).digest("hex"),
  duration: durationOf(move),
  stepCount: move.steps.length,
}))

export function getBJJMove(id: string): MovementDocument {
  const move = bjjMoves.find((move) => move.id === id)
  if (!move) throw new Error(`Unknown BJJ move: ${id}`)
  return move
}
