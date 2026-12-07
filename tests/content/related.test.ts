import { describe, expect, test } from "bun:test"
import { linkTargetsFromMarkdown, relatedPostsFor } from "../../src/lib/related"

const candidate = (id: string, tags: string[], date: string) => ({
  id,
  tags,
  publishDate: new Date(date),
})

describe("relatedPostsFor (#15)", () => {
  const post = candidate("post:a", ["robotics", "cad"], "2026-01-01")
  const candidates = [
    post,
    candidate("post:one-shared", ["robotics"], "2026-06-01"),
    candidate("post:two-shared-older", ["robotics", "cad"], "2026-02-01"),
    candidate("post:two-shared-newer", ["cad", "robotics"], "2026-03-01"),
    candidate("post:no-shared", ["history"], "2026-07-01"),
  ]

  test("ranks by shared tags, then newest, excluding self and unrelated", () => {
    expect(relatedPostsFor(post, candidates).map(({ id }) => id)).toEqual([
      "post:two-shared-newer",
      "post:two-shared-older",
      "post:one-shared",
    ])
  })

  test("honours the limit", () => {
    expect(relatedPostsFor(post, candidates, 2).map(({ id }) => id)).toEqual([
      "post:two-shared-newer",
      "post:two-shared-older",
    ])
  })
})

describe("linkTargetsFromMarkdown (#15)", () => {
  test("extracts wikilink targets by full path and basename", () => {
    expect(
      linkTargetsFromMarkdown("See [[My Learning Framework]] now"),
    ).toContain("my-learning-framework")
    expect(
      linkTargetsFromMarkdown("See [[wiki/bjj/escape#Defence|Escape]]"),
    ).toEqual(expect.arrayContaining(["wiki/bjj/escape", "escape"]))
  })

  test("extracts site-absolute post links", () => {
    expect(
      linkTargetsFromMarkdown("[post](/posts/learning-framework/)"),
    ).toContain("learning-framework")
    expect(linkTargetsFromMarkdown("[post](/posts/series/part-one/)")).toEqual(
      expect.arrayContaining(["series/part-one", "part-one"]),
    )
  })

  test("resolves relative markdown links against the source folder", () => {
    expect(linkTargetsFromMarkdown("[part](part-two.md)", ["series"])).toEqual(
      expect.arrayContaining(["series/part-two", "part-two"]),
    )
    expect(
      linkTargetsFromMarkdown("[up](../other-post.md)", ["series", "deep"]),
    ).toEqual(expect.arrayContaining(["series/other-post", "other-post"]))
  })

  test("skips external and same-page anchor links", () => {
    const targets = linkTargetsFromMarkdown(
      "[ext](https://example.com/x) [anchor](#heading) [mail](mailto:a@b.c)",
    )
    expect(targets).toEqual([])
  })
})
