import { glob } from "astro/loaders"
import { defineCollection, reference } from "astro:content"
import { z } from "astro/zod"
import type { ImageMetadata } from "astro"

import { resolve } from "node:path"

import { contentRoot } from "./lib/content-root"
import { generatePostId } from "./lib/post-id"

// Resolve collection directories relative to the vault.
const contentPath = {
  people: resolve(contentRoot, "People"),
  blog: resolve(contentRoot, "Blog"),
  projects: resolve(contentRoot, "Projects"),
  wiki: resolve(contentRoot, "Wiki"),
}

// Authors
const authors = defineCollection({
  loader: glob({
    pattern: "3urdparty.md",
    base: contentPath.people,
  }),
  schema: z.object({
    name: z.string(),
    pronouns: z.string().optional(),
    avatar: z.url().or(z.string().startsWith("/")),
    bio: z.string().optional(),
    mail: z.email().optional(),
    socials: z.record(z.string(), z.url()).optional(),
  }),
})

// Shared post fields
const postFields = ({ image }: { image: () => z.ZodType<ImageMetadata> }) =>
  z.object({
    title: z.string(),
    description: z.string(),
    publishDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    order: z.number().optional(),
    tags: z
      .array(z.string())
      .default([])
      .transform((tags) => [...new Set(tags.map((tag) => tag.toLowerCase()))]),
    authors: z.array(reference("authors")).default([]),
    coverImage: z
      .object({
        alt: z.string(),
        src: image(),
      })
      .optional(),
    externalUrl: z.url().optional(),
    ogImage: z.string().optional(),
    ignore: z.boolean().default(false),
    draft: z.boolean().default(false),
  })

// Blog posts
const post = defineCollection({
  loader: glob({
    pattern: ["**/[^_]*.{md,mdx}", "**/.{md,mdx}", "!sop.md"],
    base: contentPath.blog,
    // Obsidian folder notes (`<folder>/.md`) become `<folder>/index`;
    // see src/lib/post-id.ts (#30).
    generateId: generatePostId,
  }),
  schema: postFields,
})

// Projects
const project = defineCollection({
  loader: glob({
    pattern: ["*/*.{md,mdx}", "!*/logs/**", "!ProductivityOS/**"],
    base: contentPath.projects,
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string().default(""),
      description: z.string().default(""),
      ignore: z.boolean().default(false),
      // No defaults: visibility is decided by isProjectVisible, which
      // needs to distinguish "not specified" from an explicit flag.
      private: z.boolean().optional(),
      draft: z.boolean().optional(),
      cover: image().nullable().optional(),
      cover_alt: z.string().optional(),
      links: z
        .object({
          repository: z.url().optional(),
          website: z.url().optional(),
        })
        .default({}),
      order: z.number().default(999),
      stack: z.array(z.string()).default([]),
      status: z.string().optional(),
    }),
})

// Project logs
const projectLog = defineCollection({
  loader: glob({
    pattern: ["*/logs/**/[^_]*.{md,mdx}", "!Arach9/logs/log.mdx"],
    base: contentPath.projects,
    deferRender: true,
  }),
  schema: postFields,
})

// BJJ pose references
const poseReference = z.object({
  document: z.string(),
  time: z.number().nonnegative(),
  view: z.enum(["perspective", "front", "side", "top"]).optional(),
  actor: z.enum(["red", "blue"]).optional(),
})

// Wiki / subjects
const subject = defineCollection({
  loader: glob({
    pattern: [
      "**/*.{md,mdx}",
      "!Wiki.md",
      "!**/_*.{md,mdx}",
      "!**/.*.{md,mdx}",
    ],
    base: contentPath.wiki,
    generateId: ({ entry }) =>
      entry
        .replace(/\.(md|mdx)$/i, "")
        .split("/")
        .map((part) =>
          part
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, ""),
        )
        .join("/"),
  }),
  schema: z.object({
    title: z.string().default(""),
    description: z.string().default(""),
    // Folder notes marked `type: subject` are Wiki subjects; top-level
    // organizational folders (Mathematics, MechEng) have no type and
    // are not shown as subjects.
    type: z.string().optional(),
    order: z.number().default(999),
    tags: z
      .array(z.string())
      .default([])
      .transform((tags) => [...new Set(tags.map((tag) => tag.toLowerCase()))]),
    bjjMove: z.string().optional(),
    bjjRole: z.enum(["neutral", "top", "bottom"]).optional(),
    bjjEntry: z.boolean().default(false),
    bjjPreview: z
      .object({
        start: poseReference,
        end: poseReference.optional(),
      })
      .optional(),
    updatedDate: z.coerce.date().optional(),
    ignore: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
})

export const collections = {
  authors,
  post,
  project,
  projectLog,
  subject,
}
