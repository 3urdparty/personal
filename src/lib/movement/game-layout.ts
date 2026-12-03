import { graphlib, layout } from "@dagrejs/dagre"
import type { GamePlan } from "./game-plan"

export const positionSize = { width: 252, height: 136 }
export const transitionSize = { width: 242, height: 160 }
export interface MapPoint {
  x: number
  y: number
}
export interface GameLayout {
  width: number
  height: number
  positions: Record<string, MapPoint>
  transitions: Record<string, MapPoint & { points: MapPoint[]; path: string }>
}

export function layoutGamePlan(plan: GamePlan): GameLayout {
  const graph = new graphlib.Graph({ multigraph: true })
  graph.setGraph({
    rankdir: "LR",
    nodesep: 88,
    edgesep: 60,
    ranksep: 160,
    marginx: 100,
    marginy: 100,
    acyclicer: "greedy",
  })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const p of plan.positions) graph.setNode(p.id, { ...positionSize })
  for (const e of plan.transitions)
    graph.setEdge(
      e.from,
      e.to,
      {
        ...transitionSize,
        labelpos: "c",
        labeloffset: 0,
        weight: e.from === plan.entryId ? 10 : e.to === plan.entryId ? 0.1 : 1,
      },
      e.id,
    )
  layout(graph)
  const positions = Object.fromEntries(
    plan.positions.map((p) => {
      const { x, y } = graph.node(p.id)
      return [p.id, { x: x!, y: y! }]
    }),
  )
  const transitions = Object.fromEntries(
    plan.transitions.map((e) => {
      const edge = graph.edge({ v: e.from, w: e.to, name: e.id })
      const points: MapPoint[] = edge.points!
      return [
        e.id,
        {
          x: edge.x!,
          y: edge.y!,
          points,
          path: points
            .map(
              (p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`,
            )
            .join(" "),
        },
      ]
    }),
  )
  return {
    width: graph.graph().width!,
    height: graph.graph().height!,
    positions,
    transitions,
  }
}
