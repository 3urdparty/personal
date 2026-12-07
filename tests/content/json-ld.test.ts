import { describe, expect, test } from "bun:test"
import {
  blogPostingJsonLd,
  breadcrumbJsonLd,
  personJsonLd,
  serializeJsonLd,
  websiteJsonLd,
} from "../../src/lib/json-ld"

describe("personJsonLd (#13)", () => {
  test("includes only defined fields", () => {
    expect(personJsonLd({ name: "Ada" })).toEqual({
      "@type": "Person",
      name: "Ada",
    })
    expect(
      personJsonLd({
        name: "Ada",
        url: "https://example.com/authors/ada/",
        image: "https://example.com/ada.png",
        email: "mailto:ada@example.com",
        bio: "Writes code.",
        sameAs: ["https://github.com/ada"],
      }),
    ).toEqual({
      "@type": "Person",
      name: "Ada",
      url: "https://example.com/authors/ada/",
      image: "https://example.com/ada.png",
      email: "mailto:ada@example.com",
      description: "Writes code.",
      sameAs: ["https://github.com/ada"],
    })
  })
})

describe("blogPostingJsonLd (#13)", () => {
  test("builds a complete BlogPosting", () => {
    const posting = blogPostingJsonLd({
      title: "Hello",
      description: "First post",
      url: "https://example.com/posts/hello/",
      image: "https://example.com/og.png",
      datePublished: new Date("2026-01-01T00:00:00Z"),
      dateModified: new Date("2026-02-01T00:00:00Z"),
      authors: [{ name: "Ada", url: "https://example.com/authors/ada/" }],
      publisher: { name: "Ada", url: "https://example.com/" },
      keywords: ["robotics", "cad"],
      language: "en-US",
    })

    expect(posting["@type"]).toBe("BlogPosting")
    expect(posting.headline).toBe("Hello")
    expect(posting.datePublished).toBe("2026-01-01T00:00:00.000Z")
    expect(posting.dateModified).toBe("2026-02-01T00:00:00.000Z")
    expect(posting.keywords).toBe("robotics, cad")
    expect(posting.author).toEqual([
      {
        "@type": "Person",
        name: "Ada",
        url: "https://example.com/authors/ada/",
      },
    ])
    expect(posting.mainEntityOfPage).toEqual({
      "@type": "WebPage",
      "@id": "https://example.com/posts/hello/",
    })
  })

  test("falls back dateModified to publish date and omits empties", () => {
    const posting = blogPostingJsonLd({
      title: "T",
      description: "D",
      url: "https://example.com/t/",
      datePublished: new Date("2026-01-01T00:00:00Z"),
      authors: [],
      publisher: { name: "Site" },
      keywords: [],
    })
    expect(posting.dateModified).toBe(posting.datePublished)
    expect(posting).not.toHaveProperty("author")
    expect(posting).not.toHaveProperty("keywords")
    expect(posting).not.toHaveProperty("image")
  })
})

describe("breadcrumbJsonLd / websiteJsonLd (#13)", () => {
  test("numbers breadcrumb items from 1", () => {
    expect(
      breadcrumbJsonLd([
        { name: "Blog", url: "https://example.com/posts/" },
        { name: "Hello", url: "https://example.com/posts/hello/" },
      ]),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Blog",
          item: "https://example.com/posts/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Hello",
          item: "https://example.com/posts/hello/",
        },
      ],
    })
  })

  test("builds a WebSite node", () => {
    expect(
      websiteJsonLd({
        name: "Site",
        url: "https://example.com/",
        description: "Desc",
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Site",
      url: "https://example.com/",
      description: "Desc",
    })
  })
})

describe("serializeJsonLd (#13)", () => {
  test("escapes script-closing markup and round-trips", () => {
    const serialized = serializeJsonLd({
      headline: "x </script><script>alert(1)</script>",
    })
    expect(serialized).not.toContain("</script>")
    expect(serialized).toContain("\\u003c/script>")
    expect(JSON.parse(serialized).headline).toContain("</script>")
  })
})
