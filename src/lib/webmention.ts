/**
 * Webmention helpers (#6): parsing received mentions (IndieWeb jf2
 * feed from webmention.io), extracting outbound links from built
 * pages, and endpoint discovery for sending. Pure functions only —
 * callers own the network I/O.
 */

export type WebmentionType =
  | "like"
  | "repost"
  | "reply"
  | "bookmark"
  | "mention"

export type Webmention = {
  id: string
  type: WebmentionType
  url: string
  authorName?: string
  authorUrl?: string
  text?: string
  published?: Date
}

const TYPE_BY_PROPERTY: Record<string, WebmentionType> = {
  "like-of": "like",
  "repost-of": "repost",
  "in-reply-to": "reply",
  "bookmark-of": "bookmark",
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

type Jf2Entry = {
  "@type"?: string
  type?: string[]
  "wm-property"?: string
  "wm-id"?: number
  url?: string
  author?: { name?: string; url?: string }
  content?: { text?: string; html?: string }
  published?: string
}

/** Normalize a webmention.io jf2 feed (`{children: [...]}`) to mentions. */
export function parseWebmentionFeed(feed: unknown): Webmention[] {
  if (!feed || typeof feed !== "object") return []
  const children = (feed as { children?: unknown }).children
  if (!Array.isArray(children)) return []

  const mentions: Webmention[] = []
  for (const child of children as Jf2Entry[]) {
    if (!child || typeof child !== "object" || !child.url) continue
    const type = TYPE_BY_PROPERTY[child["wm-property"] ?? ""] ?? "mention"
    const published = child.published ? new Date(child.published) : undefined
    mentions.push({
      id: String(child["wm-id"] ?? child.url),
      type,
      url: child.url,
      authorName: child.author?.name,
      authorUrl: child.author?.url,
      text:
        child.content?.text ??
        (child.content?.html ? stripHtml(child.content.html) : undefined),
      published:
        published && !Number.isNaN(published.getTime()) ? published : undefined,
    })
  }
  return mentions
}

/**
 * Absolute external links in an HTML document, resolved against the
 * page URL and de-duplicated (order-preserving). Fragments are dropped;
 * same-host links are excluded (webmentions target other sites).
 */
export function extractOutboundLinks(html: string, pageUrl: string): string[] {
  const links = new Set<string>()
  let pageHost: string | null = null
  try {
    pageHost = new URL(pageUrl).host
  } catch {
    return []
  }
  for (const match of html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi)) {
    const href = match[1].trim()
    if (!href || href.startsWith("#") || href.startsWith("mailto:")) continue
    try {
      const url = new URL(href, pageUrl)
      url.hash = ""
      if (url.host === pageHost) continue
      if (url.protocol !== "http:" && url.protocol !== "https:") continue
      links.add(url.href)
    } catch {
      continue
    }
  }
  return [...links]
}

/** Find a target page's webmention endpoint from its HTTP headers/HTML. */
export function findWebmentionEndpoint(
  html: string,
  pageUrl: string,
): string | null {
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0]
    const rel = tag.match(/\brel="([^"]*)"/i)?.[1] ?? ""
    if (!rel.toLowerCase().split(/\s+/).includes("webmention")) continue
    const href = tag.match(/\bhref="([^"]*)"/i)?.[1]
    if (!href) continue
    try {
      return new URL(href, pageUrl).href
    } catch {
      return null
    }
  }
  return null
}
