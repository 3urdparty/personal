import { readFile, readdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import {
  parseGamePlan,
  type GameNote,
} from "../../src/lib/movement/game-plan.ts"
import { layoutGamePlan } from "../../src/lib/movement/game-layout.ts"
import { parseMovement } from "../../src/lib/movement/validation.ts"

const repo = resolve(import.meta.dir, "../..")
const contentRoot = resolve(
  process.env.CONTENT_ROOT ?? resolve(repo, ".vault-content"),
)
const bjj = resolve(contentRoot, "Wiki/BJJ")
const sourcePath = resolve(repo, "src/data/bjj-game-plan.md")
const outputPath = resolve(bjj, "Gameplan.canvas")
const diameter = 184

async function notesIn(directory: "positions" | "transitions") {
  const files = (await readdir(resolve(bjj, directory))).filter((file) =>
    file.endsWith(".md"),
  )
  return Promise.all(
    files.map(async (file): Promise<GameNote> => {
      const raw = await readFile(resolve(bjj, directory, file), "utf8")
      const data = Bun.YAML.parse(raw.split("---")[1]) as Record<string, any>
      return {
        path: `${directory}/${file}`,
        title: data.title,
        description: data.description,
        role: data.bjjRole,
        entry: data.bjjEntry,
        preview: data.bjjPreview,
        move: data.bjjMove,
      }
    }),
  )
}

const documents = Object.fromEntries(
  (
    await Promise.all(
      ["moves", "poses"].map(async (directory) =>
        Promise.all(
          (
            await readdir(resolve(bjj, directory))
          )
            .filter((file) => file.endsWith(".movement"))
            .map(
              async (file) =>
                [
                  `${directory}/${file.slice(0, -9)}`,
                  parseMovement(
                    JSON.parse(
                      await readFile(resolve(bjj, directory, file), "utf8"),
                    ),
                  ),
                ] as const,
            ),
        ),
      ),
    )
  ).flat(),
)

const notes = [
  ...(await notesIn("positions")),
  ...(await notesIn("transitions")),
]
const source = await readFile(sourcePath, "utf8")
const plan = parseGamePlan(source, notes, documents, {
  sourcePath: "src/data/bjj-game-plan.md",
})
const layout = layoutGamePlan(plan)
const positionIds = new Map(
  plan.positions.map((position, index) => [position.id, `position-${index}`]),
)
const transitionIds = new Map(
  plan.transitions.map((transition, index) => [
    transition.id,
    `transition-${index}`,
  ]),
)

const nodes = [
  ...plan.positions.map((position) => {
    const point = layout.positions[position.id]
    return {
      id: positionIds.get(position.id),
      type: "file",
      file: `Wiki/BJJ/${position.notePath}`,
      x: Math.round(point.x - diameter / 2),
      y: Math.round(point.y - diameter / 2),
      width: diameter,
      height: diameter,
      color:
        position.role === "top" ? "4" : position.role === "bottom" ? "5" : "3",
    }
  }),
  ...plan.transitions.map((transition) => {
    const point = layout.transitions[transition.id]
    return {
      id: transitionIds.get(transition.id),
      type: "file",
      file: `Wiki/BJJ/${transition.notePath}`,
      x: Math.round(point.x - diameter / 2),
      y: Math.round(point.y - diameter / 2),
      width: diameter,
      height: diameter,
      color: "6",
    }
  }),
]

const edges = plan.transitions.flatMap((transition, index) => [
  {
    id: `edge-${index}-in`,
    fromNode: positionIds.get(transition.from),
    fromSide: "right",
    toNode: transitionIds.get(transition.id),
    toSide: "left",
  },
  {
    id: `edge-${index}-out`,
    fromNode: transitionIds.get(transition.id),
    fromSide: "right",
    toNode: positionIds.get(transition.to),
    toSide: "left",
  },
])

await writeFile(
  outputPath,
  `${JSON.stringify({ nodes, edges }, null, 2)}\n`,
  "utf8",
)

console.log(
  `Generated ${outputPath} with ${plan.positions.length} positions and ${plan.transitions.length} moves.`,
)
