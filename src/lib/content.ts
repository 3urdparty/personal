import { SITE } from "@/consts"
import {
  getAllPosts,
  getAllProjectLogs,
  getPostTags,
  getRegularPosts,
  sortMDByDate,
  type PostEntry,
} from "@/data/post"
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
