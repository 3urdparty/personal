import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { basename, extname, join, resolve } from "node:path"
import type { AddressInfo } from "node:net"
// Static imports on purpose: dynamic imports from inside Astro hooks
// fail with "Vite module runner has been closed" (#60).
import * as esbuild from "esbuild"
import { chromium, type Browser } from "playwright"
import { slugifySegment } from "../related"
import {
  excalidrawStem,
  isExcalidrawFilename,
  parseEmbeddedFiles,
  parseExcalidrawScene,
  type ExcalidrawScene,
} from "./parse"
import { sceneToSvg, type ResolvedImage } from "./render"

/**
 * Pre-export of vault Excalidraw drawings (#1, #60).
 *
 * The vault holds the `.excalidraw.md` sources; the site build converts
 * them here (via the Astro integration in astro.config.ts, and manually
 * with `bun run export:excalidraw`) into `public/excalidraw/*` at stable
 * URLs, which embeds reference directly (the MDX `ExcalidrawDiagram`
 * component and plain-Markdown `<img>` fallbacks).
 *
 * Primary path: the official Excalidraw exporter (`exportToBlob` at 2×)
 * in headless Chromium, so PNGs match the editor rendering — sketchy
 * roughness, real fonts, proper arrowheads. If Chromium is unavailable
 * or an export fails, that drawing falls back to the built-in SVG
 * renderer (`render.ts`) instead of breaking the build.
 *
 * Exports are skipped while the output is newer than the source, so
 * repeat builds only convert changed drawings, and outputs whose
 * sources disappeared are removed. Files that fail to parse are
 * reported but never break the rest of the build.
 */

export type ExportResult = {
  written: string[]
  skipped: number
  failures: string[]
  usedPngExporter: boolean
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

const STATIC_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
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

type BinaryFile = {
  mimeType: string
  id: string
  dataURL: string
  created: number
}

type DrawingJob = {
  sourcePath: string
  pngName: string
  svgName: string
  pngPath: string
  svgPath: string
  svgFresh: boolean
  scene: ExcalidrawScene
  binaryFiles: Record<string, BinaryFile>
  resolvedImages: Map<string, ResolvedImage>
}

function buildBinaryFiles(
  scene: ExcalidrawScene,
  embeddedFiles: Map<string, string>,
  vaultRoot: string,
): {
  binaryFiles: Record<string, BinaryFile>
  resolvedImages: Map<string, ResolvedImage>
} {
  const binaryFiles: Record<string, BinaryFile> = {}
  const resolvedImages = new Map<string, ResolvedImage>()

  for (const [fileId, embedded] of Object.entries(scene.files ?? {})) {
    if (!embedded.dataURL) continue
    binaryFiles[fileId] = {
      mimeType: embedded.mimeType ?? "image/png",
      id: embedded.id ?? fileId,
      dataURL: embedded.dataURL,
      created: embedded.created ?? Date.now(),
    }
    resolvedImages.set(fileId, { href: embedded.dataURL })
  }

  for (const [fileId, relativePath] of embeddedFiles) {
    if (binaryFiles[fileId]) continue
    const imagePath = resolve(vaultRoot, relativePath)
    if (!existsSync(imagePath)) continue
    const ext = extname(imagePath).toLowerCase()
    const mime = MIME_TYPES[ext]
    if (!mime) continue
    const buffer = readFileSync(imagePath)
    const dataURL = `data:${mime};base64,${buffer.toString("base64")}`
    binaryFiles[fileId] = {
      mimeType: mime,
      id: fileId,
      dataURL,
      created: Date.now(),
    }
    const size = sniffImageSize(buffer, ext)
    resolvedImages.set(fileId, {
      href: dataURL,
      width: size?.width,
      height: size?.height,
    })
  }

  return { binaryFiles, resolvedImages }
}

async function ensureHarnessBundle(): Promise<string> {
  const bundleDir = resolve(
    process.cwd(),
    "node_modules/.cache/excalidraw-harness",
  )
  const entry = resolve(process.cwd(), "scripts/excalidraw/harness.ts")
  const bundleJs = join(bundleDir, "harness.js")
  const stale =
    !existsSync(bundleJs) ||
    statSync(entry).mtimeMs > statSync(bundleJs).mtimeMs
  if (stale) {
    mkdirSync(bundleDir, { recursive: true })
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      platform: "browser",
      format: "iife",
      target: "es2022",
      outfile: bundleJs,
      define: { "process.env.NODE_ENV": '"production"' },
      conditions: ["production"],
      loader: { ".woff2": "file" },
      logLevel: "warning",
    })
    writeFileSync(
      join(bundleDir, "index.html"),
      `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="./harness.css"></head><body><script src="./harness.js"></script></body></html>`,
    )
  }
  return bundleDir
}

/**
 * Render PNGs with the official Excalidraw exporter in headless
 * Chromium. Returns PNG bytes by output filename; an empty map when
 * the browser/bundle is unavailable (callers fall back to SVG).
 */
async function exportPngsWithBrowser(
  jobs: DrawingJob[],
): Promise<Map<string, Buffer>> {
  const results = new Map<string, Buffer>()
  if (jobs.length === 0) return results

  let server: ReturnType<typeof createServer> | undefined
  let browser: Browser | undefined
  try {
    const bundleDir = await ensureHarnessBundle()
    server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://localhost")
      const rel = url.pathname === "/" ? "/index.html" : url.pathname
      const file = join(bundleDir, rel)
      if (!file.startsWith(bundleDir) || !existsSync(file)) {
        response.writeHead(404).end()
        return
      }
      response.writeHead(200, {
        "content-type":
          STATIC_TYPES[extname(file)] ?? "application/octet-stream",
      })
      response.end(readFileSync(file))
    })
    await new Promise<void>((resolvePromise) =>
      server?.listen(0, "127.0.0.1", resolvePromise),
    )
    const port = (server.address() as AddressInfo).port

    browser = await chromium.launch({ args: ["--no-sandbox"] })
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.waitForFunction(
      () =>
        (window as unknown as { __excalidrawHarnessReady?: boolean })
          .__excalidrawHarnessReady === true,
      null,
      { timeout: 30000 },
    )

    for (const job of jobs) {
      try {
        const payload: {
          elements: unknown[]
          appState: Record<string, unknown>
          files: Record<string, BinaryFile>
        } = {
          elements: job.scene.elements ?? [],
          appState: (job.scene.appState ?? {}) as Record<string, unknown>,
          files: job.binaryFiles,
        }
        const base64 = await Promise.race([
          page.evaluate<string, typeof payload>(async (payload) => {
            const w = window as unknown as {
              __exportExcalidrawPng: (p: unknown) => Promise<string>
            }
            return w.__exportExcalidrawPng(payload)
          }, payload),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("PNG export timed out")), 30000),
          ),
        ])
        results.set(job.pngName, Buffer.from(base64, "base64"))
      } catch (error) {
        // Per-drawing failure: caller falls back to SVG for this job.
        console.warn(
          `[excalidraw] PNG export failed for ${job.pngName}:`,
          error instanceof Error ? error.message : error,
        )
      }
    }
  } catch (error) {
    // Browser/bundle unavailable: caller falls back to SVG for all jobs.
    console.warn(
      "[excalidraw] PNG export unavailable, falling back to SVG:",
      error instanceof Error ? error.message : error,
    )
    return new Map()
  } finally {
    await browser?.close().catch(() => {})
    server?.close()
  }
  return results
}

export async function exportExcalidrawDiagrams(opts: {
  vaultRoot: string
  outDir: string
  /** Attempt official PNG export first (default true); false = SVG only. */
  png?: boolean
}): Promise<ExportResult> {
  const { vaultRoot, outDir } = opts
  const written: string[] = []
  const failures: string[] = []
  let skipped = 0
  const usedNames = new Map<string, number>()
  const expectedNames = new Set<string>()

  mkdirSync(outDir, { recursive: true })

  type Planned = {
    sourcePath: string
    pngName: string
    svgName: string
    pngPath: string
    svgPath: string
    svgFresh: boolean
  }
  const planned: Planned[] = []
  for (const sourcePath of findDrawings(vaultRoot)) {
    const stem =
      slugifySegment(excalidrawStem(basename(sourcePath))) || "diagram"
    const seen = usedNames.get(stem) ?? 0
    usedNames.set(stem, seen + 1)
    const pngName = seen === 0 ? `${stem}.png` : `${stem}-${seen + 1}.png`
    const svgName = seen === 0 ? `${stem}.svg` : `${stem}-${seen + 1}.svg`
    expectedNames.add(pngName)
    expectedNames.add(svgName)
    const pngPath = join(outDir, pngName)
    const svgPath = join(outDir, svgName)

    try {
      const sourceMtime = statSync(sourcePath).mtimeMs
      const pngFresh =
        existsSync(pngPath) && statSync(pngPath).mtimeMs >= sourceMtime
      if (pngFresh) {
        skipped++
        continue
      }
      planned.push({
        sourcePath,
        pngName,
        svgName,
        pngPath,
        svgPath,
        svgFresh:
          existsSync(svgPath) && statSync(svgPath).mtimeMs >= sourceMtime,
      })
    } catch {
      failures.push(basename(sourcePath))
    }
  }

  const jobs: DrawingJob[] = []
  for (const item of planned) {
    try {
      const text = readFileSync(item.sourcePath, "utf8")
      const scene = parseExcalidrawScene(text)
      if (!scene) {
        failures.push(basename(item.sourcePath))
        continue
      }
      const { binaryFiles, resolvedImages } = buildBinaryFiles(
        scene,
        parseEmbeddedFiles(text),
        vaultRoot,
      )
      jobs.push({ ...item, scene, binaryFiles, resolvedImages })
    } catch {
      failures.push(basename(item.sourcePath))
    }
  }

  const pngResults =
    opts.png === false
      ? new Map<string, Buffer>()
      : await exportPngsWithBrowser(jobs)
  const usedPngExporter = pngResults.size > 0

  for (const job of jobs) {
    const png = pngResults.get(job.pngName)
    if (png) {
      writeFileSync(job.pngPath, png)
      if (existsSync(job.svgPath)) unlinkSync(job.svgPath)
      written.push(job.pngName)
      continue
    }
    if (job.svgFresh) {
      skipped++
      // A stale PNG from an older source must not shadow the fresh SVG.
      if (existsSync(job.pngPath)) unlinkSync(job.pngPath)
      continue
    }
    writeFileSync(
      job.svgPath,
      sceneToSvg(job.scene, (fileId) => job.resolvedImages.get(fileId) ?? null),
    )
    if (existsSync(job.pngPath)) unlinkSync(job.pngPath)
    written.push(job.svgName)
  }

  // Remove outputs whose sources disappeared or were renamed.
  for (const entry of readdirSync(outDir)) {
    if (
      (entry.endsWith(".svg") || entry.endsWith(".png")) &&
      !expectedNames.has(entry)
    ) {
      unlinkSync(join(outDir, entry))
    }
  }

  return { written, skipped, failures, usedPngExporter }
}
