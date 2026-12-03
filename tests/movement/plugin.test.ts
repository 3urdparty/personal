/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import { createMovementDocument } from "../../src/lib/movement/create"
import {
  canvasFiles,
  matchCanvasMovementCards,
  movementCanvasFiles,
} from "../../plugins/movement-studio/src/canvas-model"
import {
  parseMovement,
  serializeMovement,
  validateMovement,
} from "../../src/lib/movement/validation"

const root = resolve(import.meta.dir, "../..")
const contentRoot = resolve(process.env.CONTENT_ROOT ?? resolve(root, "src/content"))

describe("Movement Studio files", () => {
  test("creates a valid single-person movement document", () => {
    const movement = createMovementDocument({
      id: "technical-stand-up",
      title: "Technical stand-up",
      kind: "technique",
      actors: ["red"],
    })
    expect(validateMovement(movement)).toEqual({ valid: true, errors: [] })
    expect(movement.steps[0]).toMatchObject({ start: 0, end: 2 })
    expect(
      JSON.parse(serializeMovement(movement)).keyframes[0].actors.blue,
    ).toBeUndefined()
  })

  test("all movement filenames match their document identifiers", () => {
    const directories = [
      "Movements",
      "Wiki/BJJ/moves",
      "Wiki/BJJ/poses",
    ]
    const files = directories.flatMap((directory) =>
      readdirSync(resolve(contentRoot, directory))
        .filter((file) => file.endsWith(".movement"))
        .map((file) => resolve(contentRoot, directory, file)),
    )
    expect(files).toHaveLength(13)
    for (const path of files) {
      const movement = parseMovement(JSON.parse(readFileSync(path, "utf8")))
      expect(path.endsWith(`/${movement.id}.movement`)).toBeTrue()
    }
  })

  test("plugin metadata is release-ready and mobile-view compatible", () => {
    const manifest = JSON.parse(
      readFileSync(
        resolve(root, "plugins/movement-studio/manifest.json"),
        "utf8",
      ),
    )
    expect(manifest).toMatchObject({
      id: "movement-studio",
      version: "1.0.0",
      minAppVersion: "1.7.2",
      isDesktopOnly: false,
    })
  })

  test("matches movement file cards in Canvas without publishing other files", () => {
    const files = movementCanvasFiles({
      nodes: [
        { type: "text" },
        { type: "file", file: "Wiki/BJJ/moves/mount.movement" },
        { type: "file", file: "Wiki/BJJ/index.mdx" },
        { type: "file", file: "Movements/push-up.movement" },
      ],
    })
    expect(files).toEqual([
      "Wiki/BJJ/moves/mount.movement",
      "Movements/push-up.movement",
    ])
    expect(
      canvasFiles({
        nodes: [
          { type: "file", file: "positions/mount.md" },
          { type: "text" },
          { type: "file", file: "moves/mount.movement" },
        ],
      }),
    ).toEqual(["positions/mount.md", "moves/mount.movement"])
    expect(
      matchCanvasMovementCards(files, [
        "push-up.movement",
        "index.mdx",
        "mount.movement",
      ]),
    ).toEqual([
      "Movements/push-up.movement",
      null,
      "Wiki/BJJ/moves/mount.movement",
    ])
    expect(
      matchCanvasMovementCards(
        ["Movements/push-up.movement", "Movements/push-up.movement"],
        ["push-up.movement", "push-up.movement"],
      ),
    ).toEqual(["Movements/push-up.movement", "Movements/push-up.movement"])
    expect(
      matchCanvasMovementCards(
        [
          "Wiki/BJJ/positions/mount-top.md",
          "Wiki/BJJ/transitions/bridge-and-roll.md",
        ],
        ["mount-top", "bridge-and-roll"],
      ),
    ).toEqual([
      "Wiki/BJJ/positions/mount-top.md",
      "Wiki/BJJ/transitions/bridge-and-roll.md",
    ])
  })

  test("generated BJJ game-plan Canvas contains every position and move", () => {
    const canvas = JSON.parse(
      readFileSync(resolve(contentRoot, "Wiki/BJJ/gameplan.canvas"), "utf8"),
    )
    expect(canvas.nodes).toHaveLength(36)
    expect(canvas.edges).toHaveLength(44)
    expect(
      canvas.nodes.every(
        (node: { type: string; file: string; width: number; height: number }) =>
          node.type === "file" &&
          node.file.startsWith("Wiki/BJJ/") &&
          node.width === node.height,
      ),
    ).toBeTrue()
  })
})
