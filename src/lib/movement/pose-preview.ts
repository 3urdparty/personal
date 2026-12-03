import { Vector3 } from "three"
import { forwardKinematics, sampleMovement } from "./motion"
import { rig } from "./rig"
import { jointNames } from "./types"
import type { MovementDocument } from "./types"
import type { PoseReference } from "./game-plan"

const escape = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")

/** Orthographic, depth-sorted illustration. No browser or WebGL is needed at build time. */
export function posePreview(doc: MovementDocument, ref: PoseReference): string {
  const sample = sampleMovement(doc, ref.time)
  const eye = new Vector3(
    ...({
      front: [0, 1.3, 4],
      side: [4, 1.4, 0],
      top: [0, 5, 0.01],
      perspective: [3, 2.4, 3.8],
    }[ref.view ?? "perspective"] as [number, number, number]),
  ).normalize()
  const right = new Vector3(0, 1, 0).cross(eye).normalize()
  const up = eye.clone().cross(right).normalize()
  const project = (v: Vector3) => ({
    x: v.dot(right),
    y: -v.dot(up),
    z: v.dot(eye),
  })
  const shapes: {
    depth: number
    svg: (scale: number, ox: number, oy: number) => string
  }[] = []
  const bounds: { x: number; y: number; r: number }[] = []
  const add = (
    a: Vector3,
    b: Vector3,
    radius: number,
    fill: string,
    outline: string,
  ) => {
    const p = project(a),
      q = project(b)
    bounds.push({ ...p, r: radius }, { ...q, r: radius })
    shapes.push({
      depth: (p.z + q.z) / 2,
      svg: (s, ox, oy) =>
        `<line x1="${(p.x * s + ox).toFixed(2)}" y1="${(p.y * s + oy).toFixed(2)}" x2="${(q.x * s + ox).toFixed(2)}" y2="${(q.y * s + oy).toFixed(2)}" stroke="${outline}" stroke-width="${(2 * radius * s + 1.5).toFixed(2)}" stroke-linecap="round"/><line x1="${(p.x * s + ox).toFixed(2)}" y1="${(p.y * s + oy).toFixed(2)}" x2="${(q.x * s + ox).toFixed(2)}" y2="${(q.y * s + oy).toFixed(2)}" stroke="${fill}" stroke-width="${(2 * radius * s).toFixed(2)}" stroke-linecap="round"/>`,
    })
  }
  for (const actor of sample.activeActors) {
    const pose = sample.actors[actor]
    const world = forwardKinematics(pose)
    const isYou = actor === (ref.actor ?? "red")
    const fill = isYou ? "#d84d51" : "#4385c6"
    const outline = isYou ? "#8c3038" : "#295483"
    const offset = (
      joint: (typeof jointNames)[number],
      x: number,
      y: number,
      z: number,
    ) =>
      new Vector3(x, y, z)
        .applyQuaternion(world[joint].rotation)
        .add(world[joint].position)
    for (const name of jointNames) {
      const def = rig.joints[name]
      if (
        def.parent &&
        ![
          "leftShoulder",
          "rightShoulder",
          "leftHip",
          "rightHip",
          "head",
        ].includes(name)
      ) {
        const r =
          name === "spine" || name === "chest"
            ? 0.125
            : name === "neck"
              ? 0.045
              : def.radius * 0.85
        add(world[def.parent].position, world[name].position, r, fill, outline)
      }
    }
    add(world.leftHip.position, world.rightHip.position, 0.1, fill, outline)
    add(
      world.leftShoulder.position,
      world.rightShoulder.position,
      0.07,
      fill,
      outline,
    )
    add(world.head.position, offset("head", 0, 0.055, 0), 0.09, fill, outline)
    add(
      offset("head", 0, 0.02, 0.082),
      offset("head", 0, 0.02, 0.105),
      0.024,
      "#fff3df",
      outline,
    )
    for (const side of ["left", "right"] as const) {
      add(
        world[`${side}Wrist`].position,
        offset(`${side}Wrist`, 0, -0.08, 0.01),
        0.035,
        fill,
        outline,
      )
      add(
        world[`${side}Ankle`].position,
        offset(`${side}Ankle`, 0, -0.015, 0.12),
        0.045,
        fill,
        outline,
      )
    }
  }
  const minX = Math.min(...bounds.map((p) => p.x - p.r)),
    maxX = Math.max(...bounds.map((p) => p.x + p.r))
  const minY = Math.min(...bounds.map((p) => p.y - p.r)),
    maxY = Math.max(...bounds.map((p) => p.y + p.r))
  const scale = Math.min(
    210 / Math.max(maxX - minX, 0.1),
    130 / Math.max(maxY - minY, 0.1),
  )
  const ox = 120 - ((minX + maxX) * scale) / 2,
    oy = 78 - ((minY + maxY) * scale) / 2
  const markup = shapes
    .sort((a, b) => a.depth - b.depth)
    .map((s) => s.svg(scale, ox, oy))
    .join("")
  const focus = "; red is you, blue is your partner"
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 156" role="img" aria-label="${escape(`${doc.title}, ${ref.time} seconds${focus}`)}"><rect width="240" height="156" rx="10" fill="#edece6"/><path d="M14 139H226" stroke="#c9c9c0" stroke-width="1"/>${markup}</svg>`
}
