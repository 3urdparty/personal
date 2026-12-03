import { test, expect } from "@playwright/test"
import { readFile } from "node:fs/promises"

const root = "/subjects/bjj/"
test("BJJ is part of Subjects and the relocated studies library loads, filters, and changes studies", async ({
  page,
}) => {
  await page.goto("/subjects/")
  await page
    .getByRole("link", { name: "Brazilian Jiu-Jitsu", exact: true })
    .click()
  await expect(page.locator("[data-map-viewport]")).toBeVisible()
  await page
    .getByRole("link", { name: "Movement studies", exact: true })
    .click()
  await expect(page.locator("[data-movement-player] canvas")).toBeVisible()
  await expect(page.locator("[data-bjj-card]:visible")).toHaveCount(7)
  await page.getByLabel("Filter BJJ studies").selectOption("position")
  await expect(page.locator("[data-bjj-card]:visible")).toHaveCount(3)
  await page.getByLabel("Filter BJJ studies").selectOption("technique")
  await expect(page.locator("[data-bjj-card]:visible")).toHaveCount(4)
  await page.getByLabel("Search BJJ studies").fill("no-gi")
  await expect(page.locator("[data-bjj-card]:visible")).toHaveCount(3)
  await page.getByLabel("Select BJJ study").selectOption("scissor-sweep-gi")
  await expect(page.locator("[data-step-title]")).toHaveText(
    "Establish control",
  )
  await expect(page.locator("[data-open-study]")).toHaveAttribute(
    "href",
    root + "moves/scissor-sweep-gi/",
  )
  await page.getByRole("button", { name: "Top", exact: true }).click()
  await page.locator("[data-next]").click()
  await expect(page.locator("[data-step-title]")).toHaveText(
    "Draw the weight forward",
  )
})

test("all JSON moves have generated pages and working walkthroughs", async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const catalog = await (await request.get(root + "api/v1/catalog.json")).json()
  expect(catalog.moves).toHaveLength(7)
  for (const entry of catalog.moves) {
    const data = await request.get(root + entry.url)
    expect(data.ok()).toBeTruthy()
    expect((await data.json()).id).toBe(entry.id)
    await page.goto(root + entry.page)
    await expect(page.locator("h1")).toHaveText(entry.title)
    await expect(page.locator("[data-movement-player] canvas")).toBeVisible()
    await page.getByRole("button", { name: "Side", exact: true }).click()
    await page.locator("[data-play]").click()
    await expect(page.locator("[data-play]")).toHaveText("Pause")
    await page.locator("[data-play]").click()
  }
  expect(errors).toEqual([])
  expect(
    (await (await request.get(root + "api/v1/schema.json")).json()).title,
  ).toContain("MovementDocument")
  expect(
    (
      await (
        await request.get(root + "api/v1/rigs/bjj-humanoid-v1.json")
      ).json()
    ).id,
  ).toBe("bjj-humanoid-v1")
})

test("the existing side-control note embeds a study without losing class notes", async ({
  page,
}) => {
  await page.goto(root + "sidecontrol/")
  await expect(page.locator("h1")).toHaveText("Side-control notes")
  await expect(page.locator("prose-content")).toContainText("escape")
  await expect(page.locator("[data-movement-player] canvas")).toBeVisible()
  await expect(page.locator("[data-step-title]")).toHaveText("Side control")
})

test("the editor preserves JSON through edits, undo, browser drafts and export", async ({
  page,
}) => {
  await page.goto(root + "editor/?move=scissor-sweep-gi")
  await expect(page.locator("#movement-editor-root canvas")).toBeVisible()
  const title = page.getByLabel("Title", { exact: true })
  await title.fill("A detail from class")
  await title.press("Tab")
  await page.getByRole("button", { name: "Undo", exact: true }).click()
  await expect(title).toHaveValue("Scissor sweep · gi")
  await page.getByRole("button", { name: "Redo", exact: true }).click()
  await expect(title).toHaveValue("A detail from class")
  await page.reload()
  await expect(title).toHaveValue("A detail from class")
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export JSON", exact: true }).click(),
  ])
  const path = (await download.path())!
  const data = JSON.parse(await readFile(path, "utf8"))
  expect(data.title).toBe("A detail from class")
  expect(data.keyframes[0].actors.blue.joints.leftKnee).toHaveLength(4)
  await page.locator("[data-import]").setInputFiles(path)
  await expect(title).toHaveValue("A detail from class")
})

test("the subject and editor fit narrow screens and the site theme", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of [
    root,
    root + "moves/scissor-sweep-gi/",
    root + "editor/",
  ]) {
    await page.goto(path)
    await expect(
      page.locator(path === root ? "[data-map-viewport]" : "canvas"),
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy()
  }
  await page.emulateMedia({ colorScheme: "dark" })
  await expect(page.locator("canvas")).toBeVisible()
})
