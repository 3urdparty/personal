import { build, context } from "esbuild"
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const pluginRoot = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(pluginRoot, "../..")
const dist = resolve(pluginRoot, "dist")
const vaultPlugin = resolve(
  repoRoot,
  "content/.obsidian/plugins/movement-studio",
)
const watch = process.argv.includes("--watch")

async function syncAssets() {
  await mkdir(dist, { recursive: true })
  await mkdir(vaultPlugin, { recursive: true })
  const coreStyles = await readFile(
    resolve(repoRoot, "src/lib/movement/style.css"),
    "utf8",
  )
  const pluginStyles = await readFile(resolve(pluginRoot, "styles.css"), "utf8")
  await writeFile(resolve(dist, "styles.css"), `${coreStyles}\n${pluginStyles}`)
  for (const file of ["manifest.json", "versions.json", "README.md"])
    await copyFile(resolve(pluginRoot, file), resolve(dist, file))
  await copyFile(resolve(repoRoot, "LICENSE"), resolve(dist, "LICENSE"))
  for (const file of [
    "main.js",
    "manifest.json",
    "versions.json",
    "styles.css",
    "README.md",
    "LICENSE",
  ])
    await copyFile(resolve(dist, file), resolve(vaultPlugin, file))
}

const options = {
  entryPoints: [resolve(pluginRoot, "src/main.ts")],
  outfile: resolve(dist, "main.js"),
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: "es2020",
  sourcemap: watch ? "inline" : false,
  minify: !watch,
  treeShaking: true,
  external: ["obsidian", "electron", "@codemirror/state", "@codemirror/view"],
  plugins: [
    {
      name: "movement-studio-assets",
      setup(builder) {
        builder.onEnd(async (result) => {
          if (!result.errors.length) await syncAssets()
        })
      },
    },
  ],
  logLevel: "info",
}

if (watch) {
  const builder = await context(options)
  await builder.watch()
  console.log("Movement Studio is watching for changes.")
} else await build(options)
