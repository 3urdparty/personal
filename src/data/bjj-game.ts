import { getAllSubjectEntries } from "@/data/subject"
import { bjjMoves } from "@/data/bjj"
import source from "@/data/bjj-game-plan.md?raw"
import { parseGamePlan, type GameNote } from "@/lib/movement/game-plan"
import { layoutGamePlan } from "@/lib/movement/game-layout"
import { parseMovement } from "@/lib/movement/validation"

const fixtures = import.meta.glob(
  "../../.vault-content/Wiki/BJJ/poses/*.movement",
  {
    eager: true,
    query: "?raw",
    import: "default",
  },
)
export const gameDocuments = Object.fromEntries([
  ...bjjMoves.map((move) => [`moves/${move.id}`, move] as const),
  ...Object.entries(fixtures).map(([path, value]) => {
    if (typeof value !== "string")
      throw new Error(`BJJ pose did not load as text: ${path}`)
    const move = parseMovement(JSON.parse(value))
    if (path.split("/").at(-1) !== `${move.id}.movement`)
      throw new Error(`BJJ pose filename must match id: ${path}`)
    return [`poses/${move.id}`, move] as const
  }),
])

export async function getBJJGame() {
  const entries = (await getAllSubjectEntries()).filter((entry) =>
    entry.id.startsWith("bjj/"),
  )
  const notes: GameNote[] = entries.map((entry) => ({
    path:
      entry.filePath?.split("/Wiki/BJJ/").at(-1) ?? `${entry.id.slice(4)}.md`,
    title: entry.data.title,
    description: entry.data.description,
    role: entry.data.bjjRole,
    entry: entry.data.bjjEntry,
    preview: entry.data.bjjPreview,
    move: entry.data.bjjMove,
  }))
  const plan = parseGamePlan(source, notes, gameDocuments, {
    sourcePath: "src/data/bjj-game-plan.md",
    base: import.meta.env.BASE_URL,
  })
  return { plan, layout: layoutGamePlan(plan) }
}
