/**
 * Pure helpers for related posts and backlinks (#15). Kept free of Astro
 * imports so they can be unit-tested; `src/lib/content.ts` supplies the
 * entries and file contents.
 */

export type RelatedCandidate = {
  id: string
  tags: string[]
  publishDate: Date
}

/**
 * Candidates sharing the most tags with `post`, newest first among equals.
 * The post itself and candidates with no shared tags are excluded.
 */
export function relatedPostsFor<T extends RelatedCandidate>(
  post: T,
  candidates: T[],
  limit = 5,
): T[] {
  const ownTags = new Set(post.tags)
  return candidates
    .filter((candidate) => candidate.id !== post.id)
    .map((candidate) => ({
      candidate,
      shared: candidate.tags.filter((tag) => ownTags.has(tag)).length,
    }))
    .filter(({ shared }) => shared > 0)
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        b.candidate.publishDate.getTime() - a.candidate.publishDate.getTime() ||
        a.candidate.id.localeCompare(b.candidate.id),
    )
    .slice(0, limit)
    .map(({ candidate }) => candidate)
}

export function slugifySegment(segment: string): string {
  return segment
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

function slugifyPath(path: string): string {
  return path
    .split("/")
    .filter(Boolean)
    .map(slugifySegment)
    .filter(Boolean)
    .join("/")
}

/**
 * Resolve a Markdown link target against the linking file's folder
 * (segments relative to the content root, already slugified), handling
 * `.`/`..` segments. Returns null for empty results.
 */
function resolveSegments(
  baseSegments: string[],
  target: string,
): string | null {
  const segments = [...baseSegments]
  for (const part of target.split("/")) {
    if (part === "" || part === ".") continue
    if (part === "..") segments.pop()
    else segments.push(slugifySegment(part))
  }
  const resolved = segments.filter(Boolean).join("/")
  return resolved || null
}

function stripExtension(path: string): string {
  return path.replace(/\.(md|mdx)$/i, "")
}

/**
 * Extract the post/subject slugs a Markdown source links to, from both
 * Obsidian wikilinks (`[[Note]]`, `[[folder/note#Heading|label]]`) and
 * Markdown links (`[text](/posts/foo/)`, `[text](other.md)` relative to
 * `sourceSegments`). Every target is registered under both its full slug
 * path and its last segment, matching how Obsidian resolves links by
 * note name vault-wide. External and same-page anchor links are skipped.
 */
export function linkTargetsFromMarkdown(
  source: string,
  sourceSegments: string[] = [],
): string[] {
  const targets = new Set<string>()
  const addTarget = (slug: string | null) => {
    if (!slug) return
    targets.add(slug)
    const last = slug.split("/").at(-1)
    if (last) targets.add(last)
  }

  for (const match of source.matchAll(
    /\[\[([^\]#|]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g,
  )) {
    addTarget(slugifyPath(stripExtension(match[1].trim())))
  }

  for (const match of source.matchAll(
    /\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g,
  )) {
    const raw = match[1].split("#", 1)[0]
    if (!raw || /^(?:[a-z]+:|#|\/\/)/i.test(raw)) continue
    let decoded = raw
    try {
      decoded = decodeURIComponent(raw)
    } catch {
      // Keep the raw target when it is not valid percent-encoding.
    }
    const withoutExtension = stripExtension(decoded.replace(/^\//, ""))
    if (withoutExtension.startsWith("posts/")) {
      addTarget(slugifyPath(withoutExtension.slice("posts/".length)))
    } else if (withoutExtension.startsWith("subjects/")) {
      addTarget(slugifyPath(withoutExtension.slice("subjects/".length)))
    } else if (decoded.startsWith("/")) {
      addTarget(slugifyPath(withoutExtension))
    } else {
      addTarget(resolveSegments(sourceSegments, withoutExtension))
    }
  }

  return [...targets]
}
