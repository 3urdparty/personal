import { mkdir, readFile, rm } from "node:fs/promises"
import { resolve } from "node:path"

const root = resolve(import.meta.dirname, "../..")
const dist = resolve(import.meta.dirname, "dist")
const manifest = JSON.parse(
  await readFile(resolve(import.meta.dirname, "manifest.json"), "utf8"),
)
const artifacts = resolve(root, "artifacts")
const archive = resolve(artifacts, `movement-studio-${manifest.version}.zip`)

const build = Bun.spawn(["bun", "run", "plugin:build"], {
  cwd: root,
  stdout: "inherit",
  stderr: "inherit",
})
if ((await build.exited) !== 0) process.exit(1)

await mkdir(artifacts, { recursive: true })
await rm(archive, { force: true })
const zip = Bun.spawn(
  [
    "zip",
    "-j",
    archive,
    resolve(dist, "main.js"),
    resolve(dist, "manifest.json"),
    resolve(dist, "versions.json"),
    resolve(dist, "styles.css"),
    resolve(dist, "README.md"),
    resolve(dist, "LICENSE"),
  ],
  { stdout: "inherit", stderr: "inherit" },
)
if ((await zip.exited) !== 0) process.exit(1)
console.log(archive)
