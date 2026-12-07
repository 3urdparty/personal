import { describe, expect, test } from "bun:test"
import { generateLlmsTxt } from "../../src/lib/llms"

describe("generateLlmsTxt (#20)", () => {
  test("formats title, summary, and sections as llms.txt", () => {
    const text = generateLlmsTxt({
      title: "3urdparty",
      description: "Robots and algorithms.",
      sections: [
        {
          title: "Posts",
          links: [
            {
              title: "My Learning Framework",
              url: "https://example.com/posts/learning-framework/",
              description: "How I learn.",
            },
          ],
        },
      ],
    })

    expect(text).toStartWith("# 3urdparty\n\n> Robots and algorithms.\n")
    expect(text).toContain("## Posts")
    expect(text).toContain(
      "- [My Learning Framework](https://example.com/posts/learning-framework/): How I learn.",
    )
    expect(text.endsWith("\n")).toBe(true)
  })

  test("omits empty sections and descriptions", () => {
    const text = generateLlmsTxt({
      title: "Site",
      description: "Summary.",
      sections: [
        { title: "Empty", links: [] },
        {
          title: "Projects",
          links: [
            { title: "Arach9", url: "https://example.com/projects/arach9/" },
          ],
        },
      ],
    })

    expect(text).not.toContain("## Empty")
    expect(text).toContain("- [Arach9](https://example.com/projects/arach9/)\n")
  })

  test("collapses whitespace in titles and descriptions", () => {
    const text = generateLlmsTxt({
      title: "Site\nTitle",
      description: "Line one.\nLine two.",
      sections: [
        {
          title: "Posts",
          links: [
            {
              title: "A\nB",
              url: "https://example.com/a/",
              description: "First\nsecond",
            },
          ],
        },
      ],
    })

    expect(text).toContain("# Site Title")
    expect(text).toContain("> Line one. Line two.")
    expect(text).toContain("- [A B](https://example.com/a/): First second")
  })
})
