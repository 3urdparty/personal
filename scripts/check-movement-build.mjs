import { access, readFile } from "node:fs/promises"
import { createHash } from "node:crypto"
const output = process.argv[2]
  ? new URL(
      process.argv[2].replace(/\/$/, "") + "/",
      new URL("../", import.meta.url),
    )
  : new URL("../dist/", import.meta.url)
const root = new URL("subjects/bjj/", output)
const catalog = JSON.parse(
  await readFile(new URL("api/v1/catalog.json", root), "utf8"),
)
for (const entry of catalog.moves) {
  const data = await readFile(new URL(entry.url, root))
  if (createHash("sha256").update(data).digest("hex") !== entry.sha256)
    throw new Error(`Invalid BJJ content hash: ${entry.id}`)
  if (JSON.parse(data).id !== entry.id)
    throw new Error(`Invalid BJJ reference: ${entry.id}`)
  await access(new URL(entry.page + "index.html", root))
}
for (const path of [
  "index.html",
  "editor/index.html",
  "api/v1/schema.json",
  "api/v1/rigs/bjj-humanoid-v1.json",
])
  await access(new URL(path, root))
const subjects = await readFile(new URL("subjects/index.html", output), "utf8")
if (!subjects.includes("Brazilian Jiu-Jitsu"))
  throw new Error("BJJ subject is missing from the Subjects page")
console.log(
  `Verified ${catalog.moves.length} BJJ pages, endpoints, content hashes, subject index, schema and rig.`,
)

// Verify the Markdown-driven game and every published BJJ-local link/image.
const index = await readFile(new URL("index.html", root), "utf8")
if (index.includes("data-movement-player") || !index.includes("data-bjj-game"))
  throw new Error("The BJJ index must show the game map without a 3D player")
if ((index.match(/class="bjj-map-position"/g) ?? []).length < 14)
  throw new Error("Starter game positions are missing")
await access(new URL("studies/index.html", root))
await access(new URL("game-plan.md", root))
const prefix =
  /href="([^"<>]*)\/subjects\/bjj\/studies\/"/.exec(index)?.[1] ?? ""
const { readdir } = await import("node:fs/promises")
async function checkDirectory(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir)
    if (entry.isDirectory()) await checkDirectory(url)
    else if (entry.name.endsWith(".html")) {
      const html = await readFile(url, "utf8")
      for (const [, target] of html.matchAll(/(?:href|src)="([^"<>]+)"/g)) {
        if (!target.startsWith(`${prefix}/subjects/bjj/`)) continue
        const pathname = target.split(/[?#]/)[0].slice(prefix.length + 1)
        await access(
          new URL(
            pathname + (pathname.endsWith("/") ? "index.html" : ""),
            output,
          ),
        ).catch(() => {
          throw new Error(`Broken BJJ reference in ${url.pathname}: ${target}`)
        })
      }
    } else if (entry.name.endsWith(".svg")) {
      const svg = await readFile(url, "utf8")
      if (
        !svg.includes("#d84d51") ||
        !svg.includes("#4385c6") ||
        /NaN|Infinity/.test(svg)
      )
        throw new Error(`Invalid red/blue pose image: ${url.pathname}`)
    }
  }
}
await checkDirectory(root)
console.log(
  "Verified game map, starter notes, pose images, studies catalogue and all BJJ-local links.",
)

const movementRoot = new URL("movements/", output)
const movementCatalog = JSON.parse(
  await readFile(new URL("api/v1/catalog.json", movementRoot), "utf8"),
)
if (
  movementCatalog.schemaVersion !== 2 ||
  !movementCatalog.movements.some((e) => e.id === "push-up")
)
  throw new Error("Movement catalogue must include push-up")
for (const entry of movementCatalog.movements) {
  const data = await readFile(new URL(entry.url, movementRoot))
  if (createHash("sha256").update(data).digest("hex") !== entry.sha256)
    throw new Error(`Invalid movement hash: ${entry.id}`)
  if (entry.page) await access(new URL(entry.page + "index.html", movementRoot))
  const document = JSON.parse(data)
  if (document.id !== entry.id)
    throw new Error(`Invalid movement reference: ${entry.id}`)
  if (
    entry.id === "push-up" &&
    (document.schemaVersion !== 2 ||
      document.actors?.join() !== "red" ||
      !document.documentation?.markdown ||
      document.keyframes.some((frame) => "blue" in frame.actors))
  )
    throw new Error("Push-up must publish one performer and its Markdown guide")
  const alias = await readFile(
    new URL(`api/v1/moves/${entry.id}.json`, movementRoot),
  )
  if (!alias.equals(data))
    throw new Error(`Legacy movement URL differs: ${entry.id}`)
}
for (const path of [
  "index.html",
  "api/v1/schema.json",
  "api/v1/rigs/humanoid-v1.json",
])
  await access(new URL(path, movementRoot))
const movementIndex = await readFile(
  new URL("index.html", movementRoot),
  "utf8",
)
if (movementIndex.includes(">Push-up<"))
  throw new Error("General exercises must remain API-only on the blog")
async function checkMovementLinks(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir)
    if (entry.isDirectory()) await checkMovementLinks(url)
    else if (entry.name.endsWith(".html")) {
      const html = await readFile(url, "utf8")
      for (const [, target] of html.matchAll(/(?:href|src)="([^"<>]+)"/g)) {
        if (!target.startsWith(`${prefix}/movements/`)) continue
        const pathname = target.split(/[?#]/)[0].slice(prefix.length + 1)
        await access(
          new URL(
            pathname + (pathname.endsWith("/") ? "index.html" : ""),
            output,
          ),
        ).catch(() => {
          throw new Error(
            `Broken movement reference in ${url.pathname}: ${target}`,
          )
        })
      }
    }
  }
}
await checkMovementLinks(movementRoot)
console.log(
  `Verified ${movementCatalog.movements.length} generalized movements, push-up, and content hashes.`,
)
