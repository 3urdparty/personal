import { test, expect } from "@playwright/test"
import { mkdir } from "node:fs/promises"
const root = "/subjects/bjj/"
const viewport = "[data-map-viewport]"
const getState = async (page: import("@playwright/test").Page) =>
  page
    .locator(viewport)
    .evaluate((el) => ({
      x: Number((el as HTMLElement).dataset.x),
      y: Number((el as HTMLElement).dataset.y),
      scale: Number((el as HTMLElement).dataset.scale),
    }))
const find = async (
  page: import("@playwright/test").Page,
  query: string,
  label: string,
) => {
  await page.getByLabel("Find a position or move", { exact: true }).fill(query)
  await page.getByRole("button", { name: label, exact: true }).click()
}

test("the index is a Markdown-linked game map without a 3D viewer", async ({
  page,
  request,
}, info) => {
  const errors: string[] = []
  const scripts: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("response", async (response) => {
    if (response.url().endsWith(".js"))
      scripts.push(await response.text().catch(() => ""))
  })
  await page.goto(root)
  await expect(page.locator("[data-bjj-game]")).toHaveAttribute(
    "data-initialized",
    "true",
  )
  await expect(page.locator(".bjj-map-position")).toHaveCount(14)
  await expect(page.locator(".bjj-map-transition")).toHaveCount(22)
  await expect(page.locator("canvas,[data-movement-player]")).toHaveCount(0)
  expect(scripts.some((script) => script.includes("WebGLRenderer"))).toBe(false)
  await expect(page.locator(".bjj-map-position.is-selected")).toHaveAttribute(
    "data-title",
    "Standing",
  )
  const preview = page.locator(".bjj-map-preview-pair img").first()
  const response = await request.get((await preview.getAttribute("src"))!)
  expect(response.ok()).toBeTruthy()
  expect(response.headers()["content-type"]).toContain("image/svg+xml")
  expect(await response.text()).toContain("#d84d51")
  expect(errors).toEqual([])
  if (info.project.name === "chromium") {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page
      .getByRole("button", { name: "Back to standing", exact: true })
      .click()
    await mkdir("/private/tmp/movement-generalization.yokdvP/review", { recursive: true })
    await page.screenshot({
      path: "/private/tmp/movement-generalization.yokdvP/review/map-desktop.png",
      fullPage: true,
    })
  }
})

test("position and transition notes retain map location and source-relative links work", async ({
  page,
}) => {
  await page.goto(root)
  await find(page, "closed guard", "Position: Closed guard · bottom")
  await page.getByRole("button", { name: "Zoom in", exact: true }).click()
  const before = await getState(page)
  await page
    .getByRole("link", { name: "Position: Closed guard · bottom", exact: true })
    .click()
  await expect(page).toHaveURL(root + "positions/closed-guard-bottom/")
  await expect(
    page.getByRole("heading", { name: /^Recognition/ }),
  ).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Scissor sweep · gi", exact: true }),
  ).toHaveAttribute("href", root + "transitions/scissor-sweep-gi/")
  await page
    .getByRole("link", { name: "Return to the game map", exact: true })
    .click()
  expect(await getState(page)).toEqual(before)
  await find(page, "knee-elbow", "Move: Knee-elbow escape → half guard")
  await page
    .getByRole("link", {
      name: "Move: Knee-elbow escape → half guard",
      exact: true,
    })
    .click()
  await expect(page).toHaveURL(root + "transitions/knee-elbow-escape/")
  await expect(page.locator("prose-content")).toContainText("7.5 seconds")
  await expect(
    page
      .locator(".bjj-game-connections a[href]")
      .filter({ hasText: "Half guard · bottom" }),
  ).toHaveAttribute("href", root + "positions/half-guard-bottom/")
  await expect(page.locator("[data-movement-player] canvas")).toBeVisible()
})

test("dragging, trackpad scrolling, anchored zoom, fit and keyboard navigation work", async ({
  page,
}) => {
  await page.goto(root)
  const box = (await page.locator(viewport).boundingBox())!
  const before = await getState(page)
  await page.mouse.move(box.x + 40, box.y + 40)
  await page.mouse.down()
  await page.mouse.move(box.x + 160, box.y + 110, { steps: 8 })
  await page.mouse.up()
  const dragged = await getState(page)
  expect(dragged.x - before.x).toBeCloseTo(120, 0)
  expect(dragged.y - before.y).toBeCloseTo(70, 0)
  await page.mouse.wheel(80, 100)
  await expect
    .poll(async () => (await getState(page)).y)
    .toBeCloseTo(dragged.y - 100, 0)
  await page.locator(viewport).focus()
  await page.keyboard.press("ArrowRight")
  expect((await getState(page)).x).toBeCloseTo(dragged.x - 150, 0)
  await page.keyboard.press("+")
  expect((await getState(page)).scale).toBeGreaterThan(before.scale)
  await page.getByRole("button", { name: "Fit all", exact: true }).click()
  expect((await getState(page)).scale).toBeLessThan(0.5)
  await page.locator(viewport).press("Home")
  expect((await getState(page)).scale).toBe(1)
  await expect(page.locator(".bjj-map-position.is-selected")).toHaveAttribute(
    "data-title",
    "Standing",
  )
  await page
    .getByLabel("Find a position or move", { exact: true })
    .fill("no such guard")
  await expect(page.locator("[data-map-results]")).toContainText("No matching")
  await page
    .getByLabel("Find a position or move", { exact: true })
    .press("Escape")
  await expect(page.locator("[data-map-results]")).toBeHidden()
})

test("fullscreen and linked-list navigation remain accessible", async ({
  page,
}) => {
  await page.goto(root)
  await page.getByRole("button", { name: "Fullscreen", exact: true }).click()
  await expect(page.locator("[data-map-fullscreen]")).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  const expanded = (await page.locator(viewport).boundingBox())!
  expect(expanded.height).toBeGreaterThan(450)
  await page
    .getByRole("button", { name: "Exit fullscreen", exact: true })
    .click()
  await expect(page.locator("[data-map-fullscreen]")).toHaveAttribute(
    "aria-pressed",
    "false",
  )
  await page
    .getByText("Read the game as a linked list", { exact: true })
    .click()
  await expect(page.locator(".bjj-map-list section")).toHaveCount(14)
  await page
    .locator(".bjj-map-list")
    .getByRole("link", { name: "Technical stand-up", exact: true })
    .click()
  await expect(page).toHaveURL(root + "transitions/technical-stand-up/")
})

test("map is usable on narrow screens and honors both site themes", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(root)
  await expect(page.locator(viewport)).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true)
  await find(page, "scissor", "Move: Scissor sweep · no-gi")
  const card = page.getByRole("link", {
    name: "Move: Scissor sweep · no-gi",
    exact: true,
  })
  await expect(card).toBeInViewport()
  await expect
    .poll(() =>
      card
        .locator("img")
        .evaluateAll((images) =>
          images.every(
            (img) =>
              (img as HTMLImageElement).complete &&
              (img as HTMLImageElement).naturalWidth > 0,
          ),
        ),
    )
    .toBe(true)
  await page.emulateMedia({ colorScheme: "dark" })
  expect(
    await page
      .locator(viewport)
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).not.toBe("rgb(250, 250, 247)")
  if (info.project.name === "chromium")
    await page.screenshot({
      path: "/private/tmp/movement-generalization.yokdvP/review/map-mobile.png",
      fullPage: true,
    })
})

test.describe("mobile touch", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  test("two-finger pinch zooms while keeping the map playable", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Native touch injection is available through Chromium's test protocol",
    )
    await page.goto(root)
    const box = (await page.locator(viewport).boundingBox())!
    const client = await context.newCDPSession(page)
    const y = box.y + 180,
      x = box.x + 195
    const touch = (distance: number) => [
      { x: x - distance / 2, y, id: 1 },
      { x: x + distance / 2, y, id: 2 },
    ]
    const before = await getState(page)
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: touch(90),
    })
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: touch(145),
    })
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    })
    expect((await getState(page)).scale).toBeGreaterThan(before.scale * 1.4)
    await page
      .getByRole("button", { name: "Back to standing", exact: true })
      .tap()
    expect((await getState(page)).scale).toBe(1)
  })
})
