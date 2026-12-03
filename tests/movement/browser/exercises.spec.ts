import { test, expect } from "@playwright/test"

test("the movement API exposes a one-person push-up without listing it on the blog", async ({
  page,
  request,
}) => {
  const catalog = await (
    await request.get("/movements/api/v1/catalog.json")
  ).json()
  expect(catalog.movements).toHaveLength(8)
  const entry = catalog.movements.find((m: any) => m.id === "push-up")
  expect(entry.kind).toBe("exercise")
  const movement = await (await request.get("/movements/" + entry.url)).json()
  expect(movement.actors).toEqual(["red"])
  expect(movement.keyframes[0].actors.blue).toBeUndefined()
  expect(movement.documentation.markdown).toContain("## Setup")
  await page.goto("/movements/")
  await expect(page.getByRole("link", { name: "Push-up" })).toHaveCount(0)
  await expect(page.locator("[data-movement-card]")).toHaveCount(7)
})
