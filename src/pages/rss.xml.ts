import { SITE } from "@/consts"
import { getPosts } from "@/lib/content"
import { getPostPath } from "@/data/post"
import rss from "@astrojs/rss"
import type { APIContext } from "astro"

export async function GET(context: APIContext) {
  // Drafts may be rendered in a preview build for review, but they must
  // never be announced through the feed.
  const posts = (await getPosts()).filter((post) => !post.data.draft)
  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site!,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.publishDate,
      link: getPostPath(post),
    })),
  })
}
