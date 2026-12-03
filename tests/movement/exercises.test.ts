/// <reference types="bun" />
import { test, expect } from "bun:test"
import { readFileSync } from "node:fs"
import {
  parseMovement,
  validateMovement,
  serializeMovement,
} from "../../src/lib/movement/validation"
import { sampleMovement, anchorPosition } from "../../src/lib/movement/motion"
const raw = JSON.parse(
  readFileSync(
    new URL("../../content/Movements/push-up.movement", import.meta.url),
    "utf8",
  ),
)
test("single-person exercise round trips without adding an opponent", () => {
  const movement = parseMovement(raw)
  expect(movement.actors).toEqual(["red"])
  expect(movement.kind).toBe("exercise")
  expect(JSON.parse(serializeMovement(movement))).toEqual(raw)
  expect(sampleMovement(movement, 3).activeActors).toEqual(["red"])
})
test("push-up has planted hands and toes, bounded joints, and a complete repetition", () => {
  const movement = parseMovement(raw)
  expect(movement.keyframes[0].actors.red).toEqual(
    movement.keyframes.at(-1)!.actors.red,
  )
  expect(
    sampleMovement(movement, 0).actors.red.root.position[1],
  ).toBeGreaterThan(sampleMovement(movement, 3.5).actors.red.root.position[1])
  for (let time = 0; time <= 8; time += 0.05) {
    const s = sampleMovement(movement, time)
    expect(s.diagnostics).toEqual([])
    for (const c of s.contacts) {
      const p = anchorPosition(s.actors.red, c.source)
      if ("point" in c.target) {
        const target = c.target.point
        expect(Math.hypot(...p.map((v, i) => v - target[i]))).toBeLessThan(
          0.005,
        )
      }
    }
  }
})
test("missing performers and contacts to an inactive person are rejected", () => {
  for (const mutate of [
    (m: any) => delete m.keyframes[0].actors.red,
    (m: any) => m.actors.push("red"),
    (m: any) => (m.contacts[0].source.actor = "blue"),
    (m: any) => (m.rigId = "bjj-humanoid-v1"),
  ]) {
    const m = structuredClone(raw)
    mutate(m)
    expect(validateMovement(m).valid).toBe(false)
  }
})
