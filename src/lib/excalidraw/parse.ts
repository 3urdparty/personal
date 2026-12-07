// Default import: lz-string is CommonJS, and Astro's config loader
// (Vite/Node) cannot resolve its named exports.
import LZString from "lz-string"

const { decompressFromBase64 } = LZString

/**
 * Parsing for Excalidraw drawings in the vault (#1).
 *
 * Obsidian Excalidraw notes (`.excalidraw.md`) store the scene (a
 * standard Excalidraw JSON document) in one of two fenced blocks under
 * `## Drawing`: a ```compressed-json block (LZString + Base64) or, when
 * compression is off in the plugin settings, a plain ```json block.
 * Embedded raster images are not in the scene JSON; the note lists them
 * under `## Embedded Files` as `<fileId>: [[vault/path.png]]`.
 *
 * Raw `.excalidraw` files are the scene JSON document directly.
 */

export type ExcalidrawScene = {
  type?: string
  version?: number
  source?: string
  elements?: ExcalidrawElement[]
  files?: Record<
    string,
    { mimeType?: string; id?: string; dataURL?: string; created?: number }
  >
  appState?: { theme?: string }
}

export type ExcalidrawCrop = {
  x: number
  y: number
  width: number
  height: number
}

export type ExcalidrawElement = {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  angle?: number
  strokeColor?: string
  backgroundColor?: string
  fillStyle?: string
  strokeWidth?: number
  strokeStyle?: string
  opacity?: number
  index?: string
  isDeleted?: boolean
  roundness?: { type: number } | null
  points?: [number, number][]
  polygon?: boolean
  text?: string
  fontSize?: number
  fontFamily?: number | string
  textAlign?: string
  lineHeight?: number
  startArrowhead?: string | null
  endArrowhead?: string | null
  fileId?: string | null
  scale?: [number, number]
  crop?: ExcalidrawCrop | null
  status?: string
}

function sceneFromJsonText(text: string): ExcalidrawScene | null {
  try {
    const parsed = JSON.parse(text) as ExcalidrawScene
    return Array.isArray(parsed.elements) ? parsed : null
  } catch {
    return null
  }
}

function fencedBlock(text: string, language: string): string | null {
  const match = text.match(new RegExp("```" + language + "\\n([\\s\\S]*?)```"))
  return match?.[1] ?? null
}

/** Parse a `.excalidraw.md` note or a raw `.excalidraw` JSON document. */
export function parseExcalidrawScene(text: string): ExcalidrawScene | null {
  const trimmed = text.trim()
  if (trimmed.startsWith("{")) return sceneFromJsonText(trimmed)

  const compressed = fencedBlock(text, "compressed-json")
  if (compressed) {
    const json = decompressFromBase64(compressed.replace(/\s/g, ""))
    if (json) {
      const scene = sceneFromJsonText(json)
      if (scene) return scene
    }
  }

  const plain = fencedBlock(text, "json")
  return plain ? sceneFromJsonText(plain) : null
}

/**
 * Map Excalidraw file ids to vault-relative paths from the note's
 * `## Embedded Files` section (`<id>: [[Attachments/Media/x.png]]`).
 */
export function parseEmbeddedFiles(text: string): Map<string, string> {
  const files = new Map<string, string>()
  const section = text.match(/## Embedded Files\n([\s\S]*?)(?:\n## |\n%%|$)/)
  if (!section) return files
  for (const line of section[1].split("\n")) {
    const match = line.match(/^([0-9a-fA-F]+):\s*\[\[([^\]]+)]]/)
    if (match) files.set(match[1], match[2].trim())
  }
  return files
}

/** Whether a vault filename is an Excalidraw drawing (not a library). */
export function isExcalidrawFilename(name: string): boolean {
  return /\.excalidraw(?:\.md)?$/i.test(name)
}

/** Stem of a drawing filename (`"My Diagram.excalidraw.md"` -> `"My Diagram"`). */
export function excalidrawStem(name: string): string {
  return name.replace(/\.excalidraw(?:\.md)?$/i, "")
}
