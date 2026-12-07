import { resolve } from "node:path"
import { exportExcalidrawDiagrams } from "../../src/lib/excalidraw/export"
import { contentRoot } from "../../src/lib/content-root"

/**
 * Pre-export vault Excalidraw drawings to PNG (SVG fallback) (#1, #60).
 *
 * The Astro build also does this automatically via the integration in
 * astro.config.ts; this CLI is for manual/explicit runs. PNG export
 * needs a local Chromium (`bunx playwright install chromium`); without
 * it, drawings fall back to SVG.
 */
const result = await exportExcalidrawDiagrams({
  vaultRoot: contentRoot,
  outDir: resolve(process.cwd(), "public/excalidraw"),
})

console.log(
  `Excalidraw: ${result.written.length} exported (${result.usedPngExporter ? "official PNG" : "SVG fallback"}), ${result.skipped} up to date, ${result.failures.length} failed`,
)
for (const failure of result.failures) console.error(`  failed: ${failure}`)

if (result.failures.length > 0) process.exit(1)
