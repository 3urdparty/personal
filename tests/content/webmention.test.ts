import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import {
  extractOutboundLinks,
  findWebmentionEndpoint,
  parseWebmentionFeed,
} from "../../src/lib/webmention"
import {
  parseLinkHeaderEndpoint,
  sendWebmentionsForPage,
} from "../../scripts/webmention/send"

describe("parseWebmentionFeed (#6)", () => {
  test("normalizes jf2 children by wm-property", () => {
    const mentions = parseWebmentionFeed({
      type: "feed",
      children: [
        {
          "wm-property": "like-of",
          "wm-id": 1,
          url: "https://example.com/liked",
          author: { name: "Ada", url: "https://example.com/ada" },
        },
        {
          "wm-property": "in-reply-to",
          "wm-id": 2,
          url: "https://example.com/reply",
          content: { html: "<p>Nice <strong>post</strong>!</p>" },
          published: "2026-12-01T10:00:00Z",
        },
        {
          "wm-property": "repost-of",
          "wm-id": 3,
          url: "https://example.com/reposted",
        },
        { "wm-id": 4, url: "https://example.com/mentioned" },
        { "wm-id": 5 },
      ],
    })

    expect(mentions).toHaveLength(4)
    expect(mentions[0]).toMatchObject({
      type: "like",
      authorName: "Ada",
      authorUrl: "https://example.com/ada",
    })
    expect(mentions[1].type).toBe("reply")
    expect(mentions[1].text).toBe("Nice post !")
    expect(mentions[1].published?.toISOString()).toBe(
      "2026-12-01T10:00:00.000Z",
    )
    expect(mentions[2].type).toBe("repost")
    expect(mentions[3].type).toBe("mention")
  })

  test("tolerates malformed feeds", () => {
    expect(parseWebmentionFeed(null)).toEqual([])
    expect(parseWebmentionFeed({})).toEqual([])
    expect(parseWebmentionFeed({ children: "nope" })).toEqual([])
  })
})

describe("extractOutboundLinks (#6)", () => {
  test("returns de-duplicated absolute external links only", () => {
    const html = `
      <a href="https://other.example/a#frag">a</a>
      <a href="https://other.example/a">dup</a>
      <a href="/posts/local/">same host</a>
      <a href="https://site.example/posts/x/">same host absolute</a>
      <a href="mailto:x@y.z">mail</a>
      <a href="#anchor">anchor</a>
      <a href="relative/page">relative other host via base</a>
    `
    expect(extractOutboundLinks(html, "https://site.example/posts/x/")).toEqual(
      ["https://other.example/a"],
    )
  })
})

describe("endpoint discovery (#6)", () => {
  test("finds webmention link tags regardless of attribute order", () => {
    const html = `
      <link href="https://example.com/wm" rel="webmention">
      <link rel="pingback" href="https://example.com/pb">
    `
    expect(findWebmentionEndpoint(html, "https://example.com/post")).toBe(
      "https://example.com/wm",
    )
    expect(
      findWebmentionEndpoint(
        '<link rel="stylesheet" href="/x.css">',
        "https://example.com/post",
      ),
    ).toBeNull()
  })

  test("parses HTTP Link headers", () => {
    expect(
      parseLinkHeaderEndpoint(
        '<https://example.com/wm>; rel="webmention", <https://example.com/a>; rel="alternate"',
        "https://example.com/post",
      ),
    ).toBe("https://example.com/wm")
    expect(parseLinkHeaderEndpoint(null, "https://example.com/")).toBeNull()
  })
})

describe("sendWebmentionsForPage (#6)", () => {
  let server: ReturnType<typeof Bun.serve>
  let baseUrl: string
  const received: { source: string; target: string }[] = []

  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url)
        if (url.pathname === "/page") {
          return new Response(
            `<html><head><link rel="webmention" href="/endpoint"></head><body>hi</body></html>`,
            { headers: { "content-type": "text/html" } },
          )
        }
        if (url.pathname === "/endpoint" && request.method === "POST") {
          const form = await request.formData()
          received.push({
            source: String(form.get("source")),
            target: String(form.get("target")),
          })
          return new Response(null, { status: 202 })
        }
        return new Response("nope", { status: 404 })
      },
    })
    baseUrl = `http://127.0.0.1:${server.port}`
  })

  afterAll(() => server.stop(true))

  test("discovers the endpoint and posts source+target", async () => {
    const html = `<a href="${baseUrl}/page">target</a>`
    const result = await sendWebmentionsForPage(
      "https://site.example/posts/mine/",
      html,
    )
    expect(result).toEqual({ sent: 1, skipped: 0, failed: 0 })
    expect(received).toEqual([
      {
        source: "https://site.example/posts/mine/",
        target: `${baseUrl}/page`,
      },
    ])
  })
})
