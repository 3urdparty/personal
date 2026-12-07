import { OGImageRoute } from "astro-og-canvas"
import { getEntries } from "astro:content"
import {
  getAllProjectLogs,
  getPostSlug,
  getProjectLogSlug,
  getProjectSlugFromLog,
  getRegularPosts,
  type PostEntry,
} from "@/data/post"

type OgPage = {
  title: string
  description: string
  author: string
}

async function toOgPage(entry: PostEntry): Promise<OgPage> {
  const authors = await getEntries(entry.data.authors)
  return {
    title: entry.data.title,
    description: entry.data.description,
    author: authors.map((author) => author.data.name).join(", "),
  }
}

const [posts, logs] = await Promise.all([
  getRegularPosts(),
  getAllProjectLogs(),
])

const pages: Record<string, OgPage> = Object.fromEntries([
  ...(await Promise.all(
    posts.map(async (post) => [
      `posts/${getPostSlug(post)}`,
      await toOgPage(post),
    ]),
  )),
  ...(await Promise.all(
    logs.map(async (log) => [
      `logs/${getProjectSlugFromLog(log)}/${getProjectLogSlug(log)}`,
      await toOgPage(log),
    ]),
  )),
])

export const { getStaticPaths, GET } = await OGImageRoute({
  pages,

  getImageOptions: (_path, page: OgPage) => ({
    title: page.title,
    description: [page.description, page.author].filter(Boolean).join("\n"),
    bgGradient: [
      [15, 23, 42],
      [30, 41, 59],
    ],
    border: {
      color: [229, 72, 77],
      width: 12,
      side: "block-end",
    },
    padding: 72,
    fonts: [
      "./src/assets/fonts/noto-sans-latin-400-normal.ttf",
      "./src/assets/fonts/noto-sans-latin-700-normal.ttf",
    ],
    font: {
      title: {
        size: 64,
        weight: "Bold",
        lineHeight: 1.15,
        families: ["Noto Sans"],
      },
      description: {
        size: 32,
        color: [203, 213, 225],
        lineHeight: 1.4,
        families: ["Noto Sans"],
      },
    },
  }),
})
