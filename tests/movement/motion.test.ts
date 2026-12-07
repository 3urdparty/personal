import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import {
  anchorPosition,
  durationOf,
  forwardKinematics,
  fromAngles,
  neutralPose,
  parseMovement,
  sampleMovement,
  solveLimb,
  toAngles,
  validateMovement,
} from "../../src/lib/movement/index.ts"
import { EditorHistory } from "../../src/lib/movement/history.ts"
import type { Quat } from "../../src/lib/movement/types.ts"
const contentRoot = resolve(
  process.env.CONTENT_ROOT ?? resolve(import.meta.dir, "../../.vault-content"),
)
const directory = resolve(contentRoot, "Wiki/BJJ/moves")
const moves = readdirSync(directory)
  .filter((file) => file.endsWith(".movement"))
  .map((file) =>
    parseMovement(JSON.parse(readFileSync(resolve(directory, file), "utf8"))),
  )
const fixture = moves.find((move) => move.id === "scissor-sweep-gi")!
test("all seven movement studies round trip without losing joints, contacts or notes", () => {
  assert.ok(moves.length >= 7)
  for (const move of moves) {
    assert.deepEqual(parseMovement(JSON.parse(JSON.stringify(move))), move)
    assert.ok(move.sources.length > 0)
  }
})
test("sampler is deterministic after out-of-order seeks and clamps endpoints", () => {
  const expected = sampleMovement(fixture, 4.5)
  sampleMovement(fixture, 11)
  sampleMovement(fixture, 1)
  assert.deepEqual(sampleMovement(fixture, 4.5), expected)
  assert.equal(sampleMovement(fixture, -1).time, 0)
  assert.equal(sampleMovement(fixture, Infinity).time, 0)
  assert.equal(sampleMovement(fixture, 500).time, durationOf(fixture))
})
test("quaternions interpolate shortest path across the angle wrap", () => {
  const move = structuredClone(moves.find((move) => move.id === "mount")!)
  move.contacts = []
  move.keyframes[0].actors.red.root.rotation = fromAngles([0, 179, 0])
  move.keyframes[1].actors.red.root.rotation = fromAngles([0, -179, 0])
  const middle = sampleMovement(move, 1).actors.red.root.rotation
  assert.ok(Math.abs(middle[1]) > 0.999)
  assert.ok(Math.abs(middle[3]) < 0.001)
  assert.ok(Math.abs(Math.hypot(...middle) - 1) < 1e-8)
})
test("forward kinematics uses named parent offsets and root orientation", () => {
  const pose = neutralPose([1, 1, 2])
  pose.root.rotation = fromAngles([0, 0, 90])
  const world = forwardKinematics(pose)
  assert.ok(world.head.position.x < world.pelvis.position.x)
  assert.ok(Math.abs(world.head.position.y - 1) < 1e-8)
  assert.deepEqual(
    toAngles(fromAngles([30, 20, 10])).map(Math.round),
    [30, 20, 10],
  )
})
test("two-bone IK reaches the requested hand point without stretching bones", () => {
  const pose = neutralPose(),
    before = forwardKinematics(pose)
  const target: [number, number, number] = [0.28, 1.14, 0.29]
  assert.equal(solveLimb(pose, "leftWrist", target), true)
  const after = forwardKinematics(pose),
    actual = anchorPosition(pose, { joint: "leftWrist", offset: [0, 0, 0] })
  assert.ok(Math.hypot(...actual.map((v, i) => v - target[i])) < 0.001)
  assert.ok(
    Math.abs(
      before.leftShoulder.position.distanceTo(before.leftElbow.position) -
        after.leftShoulder.position.distanceTo(after.leftElbow.position),
    ) < 1e-8,
  )
  assert.equal(solveLimb(pose, "leftWrist", [10, 10, 10]), false)
})
test("contact activation includes boundaries, and failures produce actionable diagnostics", () => {
  const move = structuredClone(moves.find((move) => move.id === "mount")!)
  move.contacts = [
    {
      id: "test-contact",
      label: "Unreachable hand",
      start: 0.5,
      end: 1.5,
      source: { actor: "red", joint: "leftWrist", offset: [0, 0, 0] },
      target: { point: [10, 10, 10] },
      solve: true,
    },
  ]
  assert.equal(sampleMovement(move, 0).contacts.length, 0)
  assert.equal(sampleMovement(move, 0.5).contacts.length, 1)
  assert.equal(sampleMovement(move, 1.5).contacts.length, 1)
  assert.equal(sampleMovement(move, 2).contacts.length, 0)
  assert.ok(
    sampleMovement(move, 1).diagnostics.some(
      (d) => d.code === "unreachable-contact",
    ),
  )
  move.keyframes.forEach((frame) => (frame.actors.red.root.position[1] = -1))
  assert.ok(
    sampleMovement(move, 0).diagnostics.some(
      (d) => d.code === "mat-penetration",
    ),
  )
})
test("invalid schemas, missing joints, unsafe IDs and broken timelines are rejected", () => {
  for (const mutate of [
    (m: any) => {
      m.schemaVersion = 2
    },
    (m: any) => {
      m.id = "../bad"
    },
    (m: any) => {
      m.rigId = "other"
    },
    (m: any) => {
      delete m.keyframes[0].actors.red.joints.leftKnee
    },
    (m: any) => {
      m.keyframes[0].actors.red.root.rotation = [0, 0, 0, 2]
    },
    (m: any) => {
      m.keyframes[1].time = 0
    },
    (m: any) => {
      m.steps[0].end = 99
    },
    (m: any) => {
      m.contacts = [
        {
          id: "bad",
          label: "Bad",
          start: 0,
          end: 999,
          solve: true,
          source: { actor: "red", joint: "head", offset: [0, 0, 0] },
          target: { point: [0, 0, 0] },
        },
      ]
    },
  ]) {
    const value = structuredClone(fixture)
    mutate(value)
    assert.equal(validateMovement(value).valid, false)
    assert.throws(() => parseMovement(value))
  }
})
test("undo/redo preserves the complete export, and a new branch discards redo", () => {
  const history = new EditorHistory(fixture),
    edited = history.current
  edited.steps[0].instruction = "A detail from class."
  edited.keyframes[0].actors.red.grips.left = "closed"
  history.commit(edited)
  assert.deepEqual(history.undo(), fixture)
  assert.deepEqual(history.redo(), edited)
  history.undo()
  const branch = history.current
  branch.title = "My study"
  history.commit(branch)
  assert.equal(history.canRedo, false)
  assert.equal(
    parseMovement(JSON.parse(JSON.stringify(history.current))).title,
    "My study",
  )
})
test("all transition samples have finite normalized transforms", () => {
  for (const move of moves)
    for (let time = 0; time <= durationOf(move); time += 0.2) {
      const sample = sampleMovement(move, time)
      for (const pose of Object.values(sample.actors)) {
        assert.ok(pose.root.position.every(Number.isFinite))
        for (const q of [
          pose.root.rotation,
          ...Object.values(pose.joints),
        ] as Quat[])
          assert.ok(
            q.every(Number.isFinite) && Math.abs(Math.hypot(...q) - 1) < 0.001,
            `${move.id} at ${time}`,
          )
      }
    }
})
test("starter teaching paths keep joints, mat clearance and active grips within tolerances", () => {
  for (const move of moves)
    for (let time = 0; time <= durationOf(move); time += 0.125) {
      assert.deepEqual(
        sampleMovement(move, time).diagnostics,
        [],
        `${move.id} at ${time}s`,
      )
    }
})
