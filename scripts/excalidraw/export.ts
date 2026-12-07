import { resolve } from "node:path"
import { exportExcalidrawDiagrams } from "../../src/lib/excalidraw/export"
import { contentRoot } from "../../src/lib/content-root"

/**
 * Pre-export vault Excalidraw drawings to SVG (#1).
 *
 * The Astro build also does this automatically via the integration in
 * astro.config.ts; this CLI is for manual/explicit runs.
 */
const result = exportExcalidrawDiagrams({
  vaultRoot: contentRoot,
  outDir: resolve(process.cwd(), "src/assets/excalidraw"),
})

console.log(
  `Excalidraw: ${result.written.length} exported, ${result.skipped} up to date, ${result.failures.length} failed`,
)
for (const failure of result.failures) console.error(`  failed: ${failure}`)

if (result.failures.length > 0) process.exit(1)
