import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { mdxToJs } from "satteri"
import { contentRoot } from "../../src/lib/content-root"
import { extractYouTubeId } from "../../src/lib/youtube"
import { remarkYouTube } from "../../src/plugins/remark-youtube"

const fixturePath = resolve(contentRoot, "Blog/fixture.mdx")

async function compile(source: string) {
  return mdxToJs(source, {
    fileURL: pathToFileURL(fixturePath),
    mdastPlugins: [remarkYouTube],
    jsx: true,
  })
}

describe("extractYouTubeId (#4)", () => {
  test("accepts bare ids and common URL forms", () => {
    expect(extractYouTubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
    expect(
      extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s"),
    ).toBe("dQw4w9WgXcQ")
    expect(extractYouTubeId("https://youtu.be/dQw4w9WgXcQ?si=xyz")).toBe(
      "dQw4w9WgXcQ",
    )
    expect(extractYouTubeId("youtube.com/shorts/dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ",
    )
    expect(extractYouTubeId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ",
    )
    expect(extractYouTubeId("https://m.youtube.com/live/dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ",
    )
  })

  test("rejects non-YouTube and malformed inputs", () => {
    expect(extractYouTubeId("https://vimeo.com/12345")).toBeNull()
    expect(extractYouTubeId("https://www.youtube.com/@channel")).toBeNull()
    expect(extractYouTubeId("https://youtu.be/short")).toBeNull()
    expect(extractYouTubeId("not a url")).toBeNull()
  })
})

describe("remarkYouTube (#4)", () => {
  test("converts a standalone MDX link to a YouTube component", async () => {
    const { code } = await compile(
      "[A great talk](https://www.youtube.com/watch?v=dQw4w9WgXcQ)",
    )
    expect(code).toContain("YouTube")
    expect(code).toContain("dQw4w9WgXcQ")
    expect(code).toContain("A great talk")
  })

  test("converts a bare URL paragraph in MDX", async () => {
    const { code } = await compile("https://youtu.be/dQw4w9WgXcQ")
    expect(code).toContain("YouTube")
    expect(code).toContain("dQw4w9WgXcQ")
  })

  test("leaves inline links in prose as links", async () => {
    const { code } = await compile(
      "Watch [this talk](https://www.youtube.com/watch?v=dQw4w9WgXcQ) later.",
    )
    expect(code).not.toContain("<YouTube")
    expect(code).toContain("dQw4w9WgXcQ")
  })
})
