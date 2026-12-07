import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { compressToBase64 } from "lz-string"
import { markdownToHtml, mdxToJs } from "satteri"
import { pathToFileURL } from "node:url"
import { contentRoot } from "../../src/lib/content-root"
import { exportExcalidrawDiagrams } from "../../src/lib/excalidraw/export"
import {
  parseEmbeddedFiles,
  parseExcalidrawScene,
  type ExcalidrawScene,
} from "../../src/lib/excalidraw/parse"
import { sceneToSvg } from "../../src/lib/excalidraw/render"
import {
  remarkObsidianAttachments,
  resolveExcalidrawAssetUrl,
} from "../../src/plugins/remark-obsidian-attachments"

const scene: ExcalidrawScene = {
  type: "excalidraw",
  version: 2,
  source: "test",
  elements: [
    {
      id: "rect",
      type: "rectangle",
      x: 0,
      y: 0,
      width: 100,
      height: 50,
      strokeColor: "#1e1e1e",
      backgroundColor: "#ff0000",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      opacity: 100,
      roundness: { type: 3 },
    },
    {
      id: "ellipse",
      type: "ellipse",
      x: 150,
      y: 0,
      width: 40,
      height: 40,
      angle: Math.PI / 4,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      opacity: 100,
    },
    {
      id: "label",
      type: "text",
      x: 0,
      y: 80,
      width: 200,
      height: 50,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      opacity: 100,
      text: "Hello\nWorld",
      fontSize: 20,
      fontFamily: 2,
      textAlign: "center",
      lineHeight: 1.25,
    },
    {
      id: "arrow",
      type: "arrow",
      x: 0,
      y: 160,
      width: 50,
      height: 20,
      strokeColor: "#e03131",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 4,
      strokeStyle: "solid",
      opacity: 100,
      points: [
        [0, 0],
        [50, 20],
      ],
      endArrowhead: "triangle",
      startArrowhead: null,
    },
    {
      id: "dashed",
      type: "line",
      x: 0,
      y: 200,
      width: 50,
      height: 0,
      strokeColor: "#1971c2",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "dashed",
      opacity: 100,
      points: [
        [0, 0],
        [50, 0],
      ],
      polygon: false,
    },
    {
      id: "img",
      type: "image",
      x: 300,
      y: 0,
      width: 20,
      height: 10,
      strokeColor: "transparent",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      opacity: 100,
      fileId: "abc123",
      scale: [1, 1],
      crop: null,
    },
    {
      id: "missing-img",
      type: "image",
      x: 300,
      y: 40,
      width: 20,
      height: 10,
      strokeColor: "transparent",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      opacity: 100,
      fileId: "missing",
      scale: [1, 1],
      crop: null,
    },
  ],
  files: {},
}

const sceneJson = JSON.stringify(scene)

function compressedNote(): string {
  return [
    "---",
    "excalidraw-plugin: parsed",
    "---",
    "# Excalidraw Data",
    "## Embedded Files",
    "abc123: [[Attachments/Media/pic.png]]",
    "%%",
    "## Drawing",
    "```compressed-json",
    compressToBase64(sceneJson),
    "```",
    "%%",
  ].join("\n")
}

describe("parseExcalidrawScene (#1)", () => {
  test("parses a compressed-json Obsidian note", () => {
    const parsed = parseExcalidrawScene(compressedNote())
    expect(parsed?.elements).toHaveLength(scene.elements?.length ?? -1)
    expect(parsed?.elements?.[2].text).toBe("Hello\nWorld")
  })

  test("parses the Embedded Files section", () => {
    expect(parseEmbeddedFiles(compressedNote()).get("abc123")).toBe(
      "Attachments/Media/pic.png",
    )
  })

  test("parses a plaintext json block and raw JSON documents", () => {
    const plain = ["## Drawing", "```json", sceneJson, "```"].join("\n")
    expect(parseExcalidrawScene(plain)?.elements).toHaveLength(
      scene.elements?.length ?? -1,
    )
    expect(parseExcalidrawScene(sceneJson)?.type).toBe("excalidraw")
  })

  test("returns null for non-drawing text", () => {
    expect(parseExcalidrawScene("# Just a note\nhello")).toBeNull()
  })
})

describe("sceneToSvg (#1)", () => {
  const svg = sceneToSvg(scene, (fileId) =>
    fileId === "abc123"
      ? { href: "data:image/png;base64,AAA", width: 20, height: 10 }
      : null,
  )

  test("renders shapes with fills, rotation, and dashed styles", () => {
    expect(svg).toContain("<svg")
    expect(svg).toContain("viewBox=")
    expect(svg).toContain("<rect")
    expect(svg).toContain('fill="#ff0000"')
    expect(svg).toContain("rotate(45")
    expect(svg).toContain("stroke-dasharray")
  })

  test("renders text and arrowheads", () => {
    expect(svg).toContain("<text")
    expect(svg).toContain("Hello")
    expect(svg).toContain("World")
    expect(svg).toContain("<marker")
    expect(svg).toContain("marker-end")
  })

  test("resolves embedded images and placeholders missing ones", () => {
    expect(svg).toContain('<image href="data:image/png;base64,AAA"')
    expect(svg).toContain("Image unavailable")
    expect(svg).not.toContain("NaN")
  })
})

describe("Excalidraw embeds in prose (#1)", () => {
  const compile = async (source: string) =>
    mdxToJs(source, {
      fileURL: pathToFileURL(join(contentRoot, "Blog/fixture.mdx")),
      mdastPlugins: [remarkObsidianAttachments],
      jsx: true,
    })

  test("renders a wiki .excalidraw.md embed as ExcalidrawDiagram", async () => {
    const { code } = await compile(
      "![[16 - Projections 2026-11-28 09.07.17.excalidraw.md|Projections diagram]]",
    )
    expect(code).toContain("ExcalidrawDiagram")
    expect(code).toContain("Projections diagram")
    expect(code).not.toContain("![[")
  })

  test("renders markdown image syntax for a .excalidraw file (no .md)", async () => {
    const { code } = await compile(
      "![Projections again](<16 - Projections 2026-11-28 09.07.25.excalidraw>)",
    )
    expect(code).toContain("ExcalidrawDiagram")
    expect(code).toContain("Projections again")
  })
})

describe("resolveExcalidrawAssetUrl (#1 follow-up)", () => {
  const publicDir = mkdtempSync(join(tmpdir(), "excalidraw-assets-"))

  afterAll(() => rmSync(publicDir, { recursive: true, force: true }))

  test("matches generated assets by slugified stem, with or without .md", async () => {
    await writeFile(
      join(publicDir, "16-projections-2026-11-28-09-07-17.svg"),
      "<svg/>",
    )
    await writeFile(join(publicDir, "stator.svg"), "<svg/>")
    expect(
      resolveExcalidrawAssetUrl(
        "Attachments/Media/16 - Projections 2026-11-28 09.07.17.excalidraw.md",
        publicDir,
      ),
    ).toBe("/excalidraw/16-projections-2026-11-28-09-07-17.svg")
    expect(
      resolveExcalidrawAssetUrl(
        "Attachments/Media/stator.excalidraw",
        publicDir,
      ),
    ).toBe("/excalidraw/stator.svg")
    expect(
      resolveExcalidrawAssetUrl(
        "Attachments/Media/missing.excalidraw",
        publicDir,
      ),
    ).toBeUndefined()
  })
})

describe("Excalidraw embeds swallowed into math nodes (#1 follow-up)", () => {
  const svgRelPath = "excalidraw/16-projections-2026-11-28-09-07-17.svg"
  const svgAbsPath = join(process.cwd(), "public", svgRelPath)
  let createdSvg = false

  beforeAll(async () => {
    if (!existsSync(svgAbsPath)) {
      createdSvg = true
      await mkdir(join(process.cwd(), "public/excalidraw"), {
        recursive: true,
      })
      await writeFile(svgAbsPath, "<svg/>")
    }
  })

  afterAll(async () => {
    if (createdSvg) await rm(svgAbsPath, { force: true })
  })

  test("converts a wiki embed after an unmatched $ when math is enabled", async () => {
    const source = [
      "It costs $5 here.",
      "",
      "![[Attachments/Media/16 - Projections 2026-11-28 09.07.17.excalidraw]]",
      "",
      "Done.",
    ].join("\n")
    const result = markdownToHtml(source, {
      features: { math: true, directive: true, rawHtml: true },
      mdastPlugins: [remarkObsidianAttachments],
      fileURL: pathToFileURL(join(contentRoot, "Blog/math-embed-fixture.md")),
    })
    const html = (result as { html: string }).html
    expect(html).toMatch(
      /\/excalidraw\/16-projections-2026-11-28-09-07-17\.(png|svg)/,
    )
    expect(html).not.toContain("![[Attachments/Media/16 - Projections")
  })
})

describe("exportExcalidrawDiagrams (#1)", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "excalidraw-test-"))
  const vaultRoot = join(tempRoot, "vault")
  const outDir = join(tempRoot, "out")

  afterAll(() => rmSync(tempRoot, { recursive: true, force: true }))

  test("exports drawings once, resolves embedded images, then skips fresh outputs", async () => {
    await mkdir(join(vaultRoot, "Attachments/Media"), { recursive: true })
    await writeFile(
      join(vaultRoot, "Attachments/Media/drawing.excalidraw.md"),
      compressedNote(),
    )
    // Minimal PNG-shaped bytes: signature + IHDR dimensions (2x3).
    const png = Buffer.alloc(24)
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0)
    png.write("IHDR", 12, "ascii")
    png.writeUInt32BE(2, 16)
    png.writeUInt32BE(3, 20)
    await writeFile(join(vaultRoot, "Attachments/Media/pic.png"), png)

    const first = await exportExcalidrawDiagrams({ vaultRoot, outDir })
    expect(first.failures).toEqual([])
    // PNG via the official exporter when Chromium is available,
    // otherwise the SVG fallback — either way exactly one output.
    expect(first.written).toHaveLength(1)
    expect(first.written[0]).toMatch(/^drawing\.(png|svg)$/)
    const outPath = join(outDir, first.written[0])
    expect(existsSync(outPath)).toBe(true)
    const content = readFileSync(outPath)
    if (first.written[0].endsWith(".png")) {
      expect([...content.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47])
    } else {
      const svg = content.toString("utf8")
      expect(svg).toContain("<svg")
      expect(svg).toContain("data:image/png;base64,")
    }

    const second = await exportExcalidrawDiagrams({ vaultRoot, outDir })
    expect(second.written).toEqual([])
    expect(second.skipped).toBe(1)
  })
})
