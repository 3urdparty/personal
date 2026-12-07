import type { APIRoute } from "astro"
import { SITE } from "@/consts"
import { getPostPath } from "@/data/post"
import { getAllProjects, getProjectPath } from "@/data/project"
import {
  getAllSubjects,
  getSubjectDescription,
  getSubjectPath,
  getSubjectTitle,
} from "@/data/subject"
import { getPosts } from "@/lib/content"
import { generateLlmsTxt, type LlmsSection } from "@/lib/llms"
import { withBase } from "@/utils/path"

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL("https://3urdparty.github.io")
  const url = (path: string) => new URL(withBase(path), base).href

  // Drafts are excluded even in preview builds: this file is an index for
  // external crawlers, not a review artifact (same rule as the RSS feed).
  const [posts, subjects, projects] = await Promise.all([
    getPosts(),
    getAllSubjects(),
    getAllProjects(),
  ])

  const sections: LlmsSection[] = [
    {
      title: "Posts",
      links: posts
        .filter((post) => !post.data.draft)
        .map((post) => ({
          title: post.data.title,
          url: url(getPostPath(post)),
          description: post.data.description,
        })),
    },
    {
      title: "Wiki",
      links: subjects
        .filter((subject) => !subject.data.draft)
        .map((subject) => ({
          title: getSubjectTitle(subject),
          url: url(getSubjectPath(subject)),
          description: getSubjectDescription(subject) || undefined,
        })),
    },
    {
      title: "Projects",
      links: projects.map((project) => ({
        title: project.data.title,
        url: url(getProjectPath(project)),
        description: project.data.description || undefined,
      })),
    },
  ]

  return new Response(
    generateLlmsTxt({
      title: SITE.title,
      description: SITE.description,
      sections,
    }),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  )
}
