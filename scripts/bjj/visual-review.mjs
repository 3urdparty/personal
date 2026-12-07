import { chromium } from "@playwright/test"
import { mkdir, readdir, readFile } from "node:fs/promises"
import { resolve, sep } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

if (process.argv.includes("--help")) {
  console.log(
    "Usage: bun run review:bjj [BJJ website URL] [output directory]\nDefaults: http://127.0.0.1:4337/subjects/bjj/ and test-results/bjj-review. Start the blog preview first.",
  )
  process.exit(0)
}
const base = new URL(
  (process.argv[2] ?? "http://127.0.0.1:4337/subjects/bjj/").replace(
    /\/?$/,
    "/",
  ),
)
if (!["http:", "https:"].includes(base.protocol))
  throw new Error("Use an HTTP or HTTPS website URL")
const output = pathToFileURL(
  resolve(process.argv[3] ?? "test-results/bjj-review") + sep,
)
await mkdir(output, { recursive: true })
const contentRoot = resolve(
  process.env.CONTENT_ROOT ??
    resolve(fileURLToPath(new URL("../..", import.meta.url)), ".vault-content"),
)
const directory = pathToFileURL(resolve(contentRoot, "Wiki/BJJ/moves") + sep)
const escape = (value) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
})
try {
  const page = await browser.newPage({
    viewport: { width: 800, height: 700 },
    deviceScaleFactor: 1,
  })
  for (const file of (await readdir(directory)).filter((f) =>
    f.endsWith(".movement"),
  )) {
    const move = JSON.parse(await readFile(new URL(file, directory), "utf8"))
    await page.goto(new URL(`moves/${move.id}/`, base).href)
    await page.locator("[data-movement-player] canvas").waitFor()
    const times =
      move.kind === "position"
        ? [0]
        : [
            ...new Set([
              ...move.steps.flatMap((step) => [
                step.start,
                (step.start + step.end) / 2,
              ]),
              move.keyframes.at(-1).time,
            ]),
          ]
    const cells = []
    for (const time of times)
      for (const view of ["side", "top"]) {
        await page.locator(`[data-view="${view}"]`).click()
        await page.locator("[data-timeline]").evaluate((input, value) => {
          input.value = String(value)
          input.dispatchEvent(new Event("input", { bubbles: true }))
        }, time)
        await page.evaluate(
          () =>
            new Promise((done) =>
              requestAnimationFrame(() => requestAnimationFrame(done)),
            ),
        )
        const buffer = await page.locator(".movement-stage").screenshot()
        cells.push(
          `<figure><figcaption>${time.toFixed(1)}s · ${view}</figcaption><img src="data:image/png;base64,${buffer.toString("base64")}"></figure>`,
        )
      }
    const sheet = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
    })
    await sheet.setContent(
      `<html lang="en"><title>${escape(move.title)}</title><style>body{background:#f5f4ee;color:#24362e;font:14px system-ui;margin:20px}h1{font-size:24px}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}figure{margin:0}img{width:100%;display:block}figcaption{padding:6px;background:#fff}</style><h1>${escape(move.title)} — steps and transition midpoints</h1><div class="grid">${cells.join("")}</div></html>`,
    )
    await sheet.screenshot({
      path: fileURLToPath(new URL(`${move.id}.png`, output)),
      fullPage: true,
    })
    await sheet.close()
    console.log(`Reviewed ${move.id}: ${cells.length} side/top frames.`)
  }
} finally {
  await browser.close()
}
