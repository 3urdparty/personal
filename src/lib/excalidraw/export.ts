import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { basename, extname, join, resolve } from "node:path"
import { slugifySegment } from "../related"
import {
  excalidrawStem,
  isExcalidrawFilename,
  parseEmbeddedFiles,
  parseExcalidrawScene,
} from "./parse"
import { sceneToSvg, type ResolvedImage } from "./render"

/**
 * Pre-export of vault Excalidraw drawings to standalone SVGs (#1).
 *
 * The vault holds the `.excalidraw.md` sources; the site build converts
 * them here (via the Astro integration in astro.config.ts, and manually
 * with `bun run export:excalidraw`) into `public/excalidraw/*.svg` at
 * stable URLs, which embeds reference directly (the MDX
 * `ExcalidrawDiagram` component and plain-Markdown `<img>` fallbacks).
 * Exports are skipped while the output is newer than the source, so
 * repeat builds only convert changed drawings, and outputs whose
 * sources disappeared are removed. Files that fail to parse are
 * reported but never break the rest of the build.
 */

export type ExportResult = {
  written: string[]
  skipped: number
  failures: string[]
}

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
}

export function sniffImageSize(
  buffer: Buffer,
  extension: string,
): { width: number; height: number } | null {
  const ext = extension.toLowerCase()
  try {
    if (ext === ".png" && buffer.length >= 24) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
    }
    if (ext === ".gif" && buffer.length >= 10) {
      return {
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8),
      }
    }
    if (ext === ".jpg" || ext === ".jpeg") {
      let offset = 2
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) break
        const marker = buffer[offset + 1]
        const length = buffer.readUInt16BE(offset + 2)
        if (
          marker >= 0xc0 &&
          marker <= 0xcf &&
          marker !== 0xc4 &&
          marker !== 0xc8 &&
          marker !== 0xcc
        ) {
          return {
            height: buffer.readUInt16BE(offset + 5),
            width: buffer.readUInt16BE(offset + 7),
          }
        }
        offset += 2 + length
      }
      return null
    }
    if (ext === ".svg") {
      const text = buffer.toString("utf8", 0, Math.min(buffer.length, 2048))
      const viewBox = text.match(
        /viewBox="([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)"/,
      )
      if (viewBox) {
        return {
          width: Number(viewBox[3]),
          height: Number(viewBox[4]),
        }
      }
      const width = text.match(/<svg[^>]*\bwidth="([\d.]+)[^"]*"/)?.[1]
      const height = text.match(/<svg[^>]*\bheight="([\d.]+)[^"]*"/)?.[1]
      if (width && height)
        return { width: Number(width), height: Number(height) }
      return null
    }
  } catch {
    return null
  }
  return null
}

function findDrawings(vaultRoot: string): string[] {
  const found: string[] = []
  const walk = (dir: string) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith(".")) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && isExcalidrawFilename(entry.name))
        found.push(full)
    }
  }
  walk(vaultRoot)
  return found
}

export function exportExcalidrawDiagrams(opts: {
  vaultRoot: string
  outDir: string
}): ExportResult {
  const { vaultRoot, outDir } = opts
  const written: string[] = []
  const failures: string[] = []
  let skipped = 0
  const usedNames = new Map<string, number>()
  const expectedNames = new Set<string>()

  mkdirSync(outDir, { recursive: true })

  for (const sourcePath of findDrawings(vaultRoot)) {
    const stem =
      slugifySegment(excalidrawStem(basename(sourcePath))) || "diagram"
    const seen = usedNames.get(stem) ?? 0
    usedNames.set(stem, seen + 1)
    const outName = seen === 0 ? `${stem}.svg` : `${stem}-${seen + 1}.svg`
    expectedNames.add(outName)
    const outPath = join(outDir, outName)

    try {
      const sourceStat = statSync(sourcePath)
      if (
        existsSync(outPath) &&
        statSync(outPath).mtimeMs >= sourceStat.mtimeMs
      ) {
        skipped++
        continue
      }

      const text = readFileSync(sourcePath, "utf8")
      const scene = parseExcalidrawScene(text)
      if (!scene) {
        failures.push(basename(sourcePath))
        continue
      }
      const embeddedFiles = parseEmbeddedFiles(text)

      const resolveImage = (fileId: string): ResolvedImage | null => {
        const embedded = scene.files?.[fileId]
        if (embedded?.dataURL) return { href: embedded.dataURL }
        const relativePath = embeddedFiles.get(fileId)
        if (!relativePath) return null
        const imagePath = resolve(vaultRoot, relativePath)
        if (!existsSync(imagePath)) return null
        const ext = extname(imagePath).toLowerCase()
        const mime = MIME_TYPES[ext]
        if (!mime) return null
        const buffer = readFileSync(imagePath)
        const size = sniffImageSize(buffer, ext)
        return {
          href: `data:${mime};base64,${buffer.toString("base64")}`,
          width: size?.width,
          height: size?.height,
        }
      }

      writeFileSync(outPath, sceneToSvg(scene, resolveImage))
      written.push(outName)
    } catch {
      failures.push(basename(sourcePath))
    }
  }

  // Remove outputs whose sources disappeared or were renamed.
  for (const entry of readdirSync(outDir)) {
    if (entry.endsWith(".svg") && !expectedNames.has(entry)) {
      unlinkSync(join(outDir, entry))
    }
  }

  return { written, skipped, failures }
}
