import { readFile } from "node:fs/promises"
import { dirname, relative, sep } from "node:path"
import { SITE, WEBMENTION } from "@/consts"
import {
  getAllPosts,
  getAllProjectLogs,
  getPostHref,
  getPostTags,
  getRegularPosts,
  sortMDByDate,
  type PostEntry,
} from "@/data/post"
import {
  getAllSubjectEntries,
  getSubjectHref,
  getSubjectTitle,
} from "@/data/subject"
import { contentRoot } from "@/lib/content-root"
import {
  linkTargetsFromMarkdown,
  relatedPostsFor,
  slugifySegment,
} from "@/lib/related"
import { parseWebmentionFeed, type Webmention } from "@/lib/webmention"
import type { CollectionEntry } from "astro:content"

export const pageTitle = (title: string) => `${title} | ${SITE.title}`

export async function getPosts(): Promise<CollectionEntry<"post">[]> {
  return sortMDByDate(
    (await getRegularPosts()).filter(
      ({ id }) => !id.includes("/") || id.endsWith("/index"),
    ),
  )
}

export { paginatePosts, POSTS_PER_PAGE } from "@/lib/pagination"

/**
 * Everything listed on `/posts`: regular posts interleaved with visible
 * project logs, newest first (#38). Listing-only by design — post routes,
 * series handling, and RSS keep using `getPosts()`/`getAllPosts()`.
 */
export async function getPostsAndProjectLogs(): Promise<PostEntry[]> {
  const [posts, logs] = await Promise.all([getPosts(), getAllProjectLogs()])
  return sortMDByDate([...posts, ...logs])
}

export async function getSubposts(): Promise<
  Map<string, CollectionEntry<"post">[]>
> {
  const posts = (await getRegularPosts()).filter(
    ({ id }) => id.includes("/") && !id.endsWith("/index"),
  )
  posts.sort(
    (a, b) =>
      (a.data.order ?? Infinity) - (b.data.order ?? Infinity) ||
      a.data.publishDate.getTime() - b.data.publishDate.getTime(),
  )
  return Map.groupBy(posts, (post) => post.id.split("/")[0])
}

/** Posts and logs sharing the most tags with `post`, for the "Related posts" section (#15). */
export async function getRelatedPosts(
  post: PostEntry,
  limit = 5,
): Promise<PostEntry[]> {
  const candidates = await getAllPosts()
  const wrap = (entry: PostEntry) => ({
    id: `${entry.collection}:${entry.id}`,
    tags: getPostTags(entry),
    publishDate: entry.data.publishDate,
    entry,
  })
  return relatedPostsFor(wrap(post), candidates.map(wrap), limit).map(
    ({ entry }) => entry,
  )
}

export type Backlink = { title: string; href: string; date: Date }

type BacklinkSource = Backlink & { id: string; filePath?: string }

async function getBacklinkSources(): Promise<BacklinkSource[]> {
  const [posts, subjects] = await Promise.all([
    getAllPosts(),
    getAllSubjectEntries(),
  ])
  return [
    ...posts.map((entry) => ({
      id: `${entry.collection}:${entry.id}`,
      title: entry.data.title,
      href: getPostHref(entry),
      date: entry.data.publishDate,
      filePath: entry.filePath,
    })),
    ...subjects.map((entry) => ({
      id: `subject:${entry.id}`,
      title: getSubjectTitle(entry),
      href: getSubjectHref(entry),
      date: entry.data.updatedDate ?? new Date(0),
      filePath: entry.filePath,
    })),
  ]
}

function sourceSegments(filePath: string | undefined): string[] {
  if (!filePath) return []
  return relative(contentRoot, dirname(filePath))
    .split(sep)
    .filter(Boolean)
    .map(slugifySegment)
    .filter(Boolean)
}

let backlinkIndexPromise: Promise<Map<string, BacklinkSource[]>> | undefined

function getBacklinkIndex(): Promise<Map<string, BacklinkSource[]>> {
  backlinkIndexPromise ??= (async () => {
    const index = new Map<string, BacklinkSource[]>()
    for (const source of await getBacklinkSources()) {
      if (!source.filePath) continue
      let text = ""
      try {
        text = await readFile(source.filePath, "utf8")
      } catch {
        continue
      }
      for (const target of linkTargetsFromMarkdown(
        text,
        sourceSegments(source.filePath),
      )) {
        const list = index.get(target) ?? []
        list.push(source)
        index.set(target, list)
      }
    }
    return index
  })()
  return backlinkIndexPromise
}

/** Notes (posts, project logs, wiki subjects) linking to `post` (#15). */
export async function getBacklinks(post: PostEntry): Promise<Backlink[]> {
  const index = await getBacklinkIndex()
  const slug = post.id.replace(/\/index$/, "")
  const keys = [slug, slug.split("/").at(-1) ?? slug]
  const selfId = `${post.collection}:${post.id}`
  const byId = new Map<string, BacklinkSource>()
  for (const key of keys) {
    for (const source of index.get(key) ?? []) {
      if (source.id !== selfId) byId.set(source.id, source)
    }
  }
  return [...byId.values()]
    .sort(
      (a, b) =>
        b.date.getTime() - a.date.getTime() || a.title.localeCompare(b.title),
    )
    .map(({ title, href, date }) => ({ title, href, date }))
}

/**
 * Webmentions received for a post URL (#6), via webmention.io.
 * Disabled (empty result, no network) until a domain is configured in
 * site.config.ts; any fetch failure also degrades to no mentions so a
 * third-party outage never breaks the build.
 */
export async function getPostWebmentions(
  targetUrl: string,
): Promise<Webmention[]> {
  const domain = WEBMENTION.domain?.trim()
  if (!domain) return []
  try {
    const feedUrl = `https://webmention.io/api/mentions.jf2?domain=${encodeURIComponent(domain)}&target=${encodeURIComponent(targetUrl)}`
    const response = await fetch(feedUrl, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return []
    return parseWebmentionFeed(await response.json())
  } catch {
    return []
  }
}

export async function getTags(): Promise<Map<string, PostEntry[]>> {
  const posts = sortMDByDate(await getAllPosts())
  const tags = new Map<string, PostEntry[]>()
  for (const post of posts) {
    for (const tag of getPostTags(post)) {
      const tagged = tags.get(tag)
      if (tagged) tagged.push(post)
      else tags.set(tag, [post])
    }
  }
  return new Map(
    [...tags].sort(
      ([a, postsA], [b, postsB]) =>
        postsB.length - postsA.length || a.localeCompare(b),
    ),
  )
}
