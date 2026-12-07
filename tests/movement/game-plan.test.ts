/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import {
  parseGamePlan,
  type GameNote,
  type PoseReference,
} from "../../src/lib/movement/game-plan"
import {
  layoutGamePlan,
  positionSize,
  transitionSize,
} from "../../src/lib/movement/game-layout"
import { posePreview } from "../../src/lib/movement/pose-preview"
import { previewId } from "../../src/lib/movement/preview-id"
import { parseMovement } from "../../src/lib/movement/validation"
import { sampleMovement } from "../../src/lib/movement/motion"
import { zoomAround } from "../../src/lib/movement/map-controller"

const contentRoot = resolve(
  process.env.CONTENT_ROOT ?? resolve(import.meta.dir, "../../.vault-content"),
)
const root = resolve(contentRoot, "Wiki/BJJ")
const documents = Object.fromEntries(
  ["moves", "poses"].flatMap((dir) =>
    readdirSync(`${root}/${dir}`)
      .filter((p) => p.endsWith(".movement"))
      .map((p) => [
        `${dir}/${p.slice(0, -9)}`,
        parseMovement(JSON.parse(readFileSync(`${root}/${dir}/${p}`, "utf8"))),
      ]),
  ),
)
const ref: PoseReference = { document: "moves/closed-guard", time: 0 }
const notes: GameNote[] = [
  {
    path: "positions/guard.md",
    title: "Guard",
    description: "Control posture",
    role: "bottom",
    entry: true,
    preview: { start: ref },
  },
  {
    path: "positions/mount.md",
    title: "Mount",
    description: "Control hips",
    role: "top",
    preview: { start: ref },
  },
  {
    path: "positions/extra.md",
    title: "Extra",
    description: "Extra",
    role: "neutral",
    preview: { start: ref },
  },
  ...["sweep-gi", "sweep-no-gi", "escape"].map((id) => ({
    path: `transitions/${id}.md`,
    title: id,
    description: id,
  })),
]
const source = `# My game
## [Guard](positions/guard.md)
- [Sweep gi](transitions/sweep-gi.md) → [Mount](positions/mount.md)
- [Sweep no-gi](transitions/sweep-no-gi.md) → [Mount](positions/mount.md)
## [Mount](positions/mount.md)
- [Escape](transitions/escape.md) → [Guard](positions/guard.md)
`
describe("Markdown game plan", () => {
  test("preserves directed cycles and parallel transitions using note identities", () => {
    const plan = parseGamePlan(source, notes, documents)
    expect(plan.positions).toHaveLength(2)
    expect(plan.transitions).toHaveLength(3)
    expect(new Set(plan.transitions.map((edge) => edge.id)).size).toBe(3)
    expect(plan.transitions[2].to).toBe(plan.positions[0].id)
    const renamed = parseGamePlan(
      source.replace("[Guard]", "[My renamed guard]"),
      notes,
      documents,
    )
    expect(renamed.positions[0].id).toBe(plan.positions[0].id)
    expect(renamed.transitions.map((edge) => edge.id)).toEqual(
      plan.transitions.map((edge) => edge.id),
    )
  })
  test("resolves source-relative note paths beneath a Pages prefix", () => {
    const plan = parseGamePlan(source, notes, documents, { base: "/personal/" })
    expect(plan.positions[0].noteUrl).toBe(
      "/personal/subjects/bjj/positions/guard/",
    )
    expect(plan.transitions[0].noteUrl).toBe(
      "/personal/subjects/bjj/transitions/sweep-gi/",
    )
  })
  test("reports malformed declarations and references with source lines", () => {
    for (const [bad, pattern] of [
      [source + "## [Guard](positions/guard.md)\n", /Duplicate position/],
      [
        source.replace("positions/mount.md)", "positions/extra.md)"),
        /Missing destination/,
      ],
      [
        source.replace("transitions/sweep-gi.md", "transitions/missing.md"),
        /Broken note link/,
      ],
      [
        source.replace("transitions/sweep-gi.md", "../outside.md"),
        /leaves the BJJ subject/,
      ],
      [
        source.replace("## [Guard](positions/guard.md)", "## Guard"),
        /must link exactly one/,
      ],
      [
        source.replace(
          "[Sweep gi](transitions/sweep-gi.md) → [Mount](positions/mount.md)",
          "Sweep gi",
        ),
        /needs a move-note link/,
      ],
      [
        source.replace(
          "## [Mount]",
          "- [Sweep gi](transitions/sweep-gi.md) → [Mount](positions/mount.md)\n## [Mount]",
        ),
        /Duplicate transition/,
      ],
    ] as const) {
      expect(() => parseGamePlan(bad, notes, documents)).toThrow(pattern)
      expect(() => parseGamePlan(bad, notes, documents)).toThrow(
        /_game-plan\.md:\d+:/,
      )
    }
  })
  test("rejects invalid preview documents and times instead of silently clamping", () => {
    for (const bad of [
      { document: "poses/missing", time: 0 },
      { ...ref, time: 999 },
      { ...ref, time: NaN },
    ]) {
      expect(() =>
        parseGamePlan(
          source,
          notes.map((n, i) => (i ? n : { ...n, preview: { start: bad } })),
          documents,
        ),
      ).toThrow(/_game-plan\.md:2:/)
    }
  })
})

function actualNotes(): GameNote[] {
  return ["positions", "transitions"].flatMap((dir) =>
    readdirSync(`${root}/${dir}`)
      .filter((f) => f.endsWith(".md"))
      .map((file) => {
        const raw = readFileSync(`${root}/${dir}/${file}`, "utf8")
        const data = Bun.YAML.parse(raw.split("---")[1]) as Record<string, any>
        return {
          path: `${dir}/${file}`,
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
const actual = parseGamePlan(
  readFileSync(
    resolve(import.meta.dir, "../../src/data/bjj-game-plan.md"),
    "utf8",
  ),
  actualNotes(),
  documents,
)
test("the complete starter game is connected from standing and has the intended recovery finish", () => {
  expect(actual.positions).toHaveLength(14)
  expect(actual.transitions).toHaveLength(22)
  const seen = new Set([actual.entryId])
  for (let i = 0; i < actual.positions.length; i++)
    for (const edge of actual.transitions)
      if (seen.has(edge.from)) seen.add(edge.to)
  expect(seen.size).toBe(actual.positions.length)
  const recovery = actual.transitions.find(
    (e) => e.move === "knee-elbow-escape",
  )!
  expect(recovery.to).toBe("positions/half-guard-bottom.md")
  expect(recovery.end.time).toBe(7.5)
  expect(
    sampleMovement(documents[recovery.end.document], recovery.end.time).step
      .title,
  ).toBe("Recover half guard")
})
test("automatic layout reserves space for every node and transition card", () => {
  const layout = layoutGamePlan(actual)
  const cards = [
    ...Object.values(layout.positions).map((p) => ({ ...p, ...positionSize })),
    ...Object.values(layout.transitions).map((p) => ({
      ...p,
      ...transitionSize,
    })),
  ]
  expect(cards.every((c) => [c.x, c.y].every(Number.isFinite))).toBe(true)
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i],
        b = cards[j]
      const overlapX = Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 1
      const overlapY = Math.abs(a.y - b.y) < (a.height + b.height) / 2 - 1
      expect(overlapX && overlapY, `Cards ${i} and ${j} overlap`).toBe(false)
    }
  expect(
    Object.values(layout.transitions).every(
      (e) => !/NaN|undefined/.test(e.path),
    ),
  ).toBe(true)
})
test("all pose fixtures validate, avoid penetration, and render deterministic red/blue images", () => {
  for (const [id, doc] of Object.entries(documents).filter(([id]) =>
    id.startsWith("poses/"),
  )) {
    expect(sampleMovement(doc, 0).diagnostics, id).toEqual([])
    for (const view of ["perspective", "front", "side", "top"] as const) {
      const r = { document: id, time: 0, view }
      const svg = posePreview(doc, r)
      expect(svg).toContain("#d84d51")
      expect(svg).toContain("#4385c6")
      expect(svg).not.toMatch(/NaN|Infinity|undefined|<script/)
      expect(posePreview(doc, r)).toBe(svg)
    }
  }
  const refs = actual.transitions.flatMap((e) => [e.start, e.end])
  const seen = new Map<string, string>()
  for (const r of refs) {
    const id = previewId(r),
      encoded = JSON.stringify(r)
    if (seen.has(id)) expect(seen.get(id)).toBe(encoded)
    seen.set(id, encoded)
  }
})
test("zooming keeps the chosen canvas point fixed and bounds zoom safely", () => {
  const state = { x: 120, y: -40, scale: 0.5 },
    point = { x: 300, y: 200 }
  const next = zoomAround(state, 1.25, point)
  expect((point.x - next.x) / next.scale).toBe(
    (point.x - state.x) / state.scale,
  )
  expect((point.y - next.y) / next.scale).toBe(
    (point.y - state.y) / state.scale,
  )
  expect(zoomAround(state, 100, point).scale).toBe(2.5)
  expect(zoomAround(state, 0, point).scale).toBe(0.04)
})

test("map previews keep the learner red when the source actor is blue", () => {
  const doc = documents["moves/closed-guard"]
  const source = posePreview(doc, {
    document: "moves/closed-guard",
    time: 0,
    actor: "red",
  })
  const palette: Record<string, string> = {
    "#d84d51": "#4385c6",
    "#4385c6": "#d84d51",
    "#8c3038": "#295483",
    "#295483": "#8c3038",
  }
  const swapped = source.replace(
    /#d84d51|#4385c6|#8c3038|#295483/g,
    (color) => palette[color],
  )
  expect(
    posePreview(doc, {
      document: "moves/closed-guard",
      time: 0,
      actor: "blue",
    }),
  ).toBe(swapped)
})
