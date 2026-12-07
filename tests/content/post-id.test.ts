import { describe, expect, test } from "bun:test"
import { generatePostId } from "../../src/lib/post-id"

describe("generatePostId", () => {
  test("normalizes an Obsidian folder note to <folder>/index (#30)", () => {
    expect(generatePostId({ entry: "learning-framework/.md" })).toBe(
      "learning-framework/index",
    )
    expect(generatePostId({ entry: "learning-framework/.mdx" })).toBe(
      "learning-framework/index",
    )
    expect(generatePostId({ entry: "series/part-one/.md" })).toBe(
      "series/part-one/index",
    )
  })

  test("normalizes a root folder note to index", () => {
    expect(generatePostId({ entry: ".md" })).toBe("index")
  })

  test("slugs folder-note folder segments", () => {
    expect(generatePostId({ entry: "My Series/.md" })).toBe("my-series/index")
  })

  test("replicates Astro's default slug for normal posts", () => {
    expect(generatePostId({ entry: "my-post.md" })).toBe("my-post")
    expect(generatePostId({ entry: "My Post.md" })).toBe("my-post")
    expect(generatePostId({ entry: "series/Part One.mdx" })).toBe(
      "series/part-one",
    )
    expect(generatePostId({ entry: "series/index.md" })).toBe("series")
  })

  test("frontmatter slug wins, as in Astro's default", () => {
    expect(
      generatePostId({ entry: "my-post.md", data: { slug: "custom-slug" } }),
    ).toBe("custom-slug")
    expect(
      generatePostId({
        entry: "learning-framework/.md",
        data: { slug: "custom-slug" },
      }),
    ).toBe("custom-slug")
  })
})
