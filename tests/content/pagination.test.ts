import { describe, expect, test } from "bun:test"
import { paginatePosts, POSTS_PER_PAGE } from "../../src/lib/pagination"

const items = Array.from({ length: 25 }, (_, i) => i + 1)

describe("paginatePosts (#16)", () => {
  test("slices 1-based pages of POSTS_PER_PAGE", () => {
    expect(POSTS_PER_PAGE).toBe(10)
    expect(paginatePosts(items, 1)).toEqual({
      items: items.slice(0, 10),
      currentPage: 1,
      totalPages: 3,
    })
    expect(paginatePosts(items, 3).items).toEqual(items.slice(20))
  })

  test("clamps out-of-range pages", () => {
    expect(paginatePosts(items, 0).currentPage).toBe(1)
    expect(paginatePosts(items, 99).currentPage).toBe(3)
    expect(paginatePosts(items, 99).items).toEqual(items.slice(20))
  })

  test("empty lists still have one page", () => {
    expect(paginatePosts([], 1)).toEqual({
      items: [],
      currentPage: 1,
      totalPages: 1,
    })
  })
})
