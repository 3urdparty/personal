import { resolve } from "node:path"
import { defineConfig } from "astro/config"
import mdx from "@astrojs/mdx"
import sitemap from "@astrojs/sitemap"
import { satteri } from "@astrojs/markdown-satteri"
import tailwindcss from "@tailwindcss/vite"
import {
  blockExpressiveCode,
  inlineExpressiveCode,
} from "./src/lib/expressive-code"
import { temmlMath } from "./src/lib/math"
import { calloutDirective } from "./src/lib/callout"
import { externalLinks } from "./src/lib/external-links"
import { headingNamespace } from "./src/lib/heading-namespace"
import { headingAnchors } from "./src/lib/heading-anchors"
import { rehypeBasePath } from "./src/plugins/rehype-base-path"
import { rehypeTableScroll } from "./src/plugins/rehype-table-scroll"
import { bjjNoteLinks } from "./src/plugins/bjj-note-links"
import { remarkMermaid } from "./src/plugins/remark-mermaid"
import { remarkObsidianAttachments } from "./src/plugins/remark-obsidian-attachments"
import { remarkReadingTime } from "./src/plugins/remark-reading-time"
import { contentRoot } from "./src/lib/content-root"
import { parsePreviewFlag } from "./src/lib/preview"

const BASE_PATH = process.env.BASE_PATH || "/"
const PREVIEW = parsePreviewFlag(process.env.PREVIEW)

export default defineConfig({
  site: "https://3urdparty.github.io",
  base: BASE_PATH,
  compressHTML: true,
  prefetch: { prefetchAll: true },
  server: { host: "127.0.0.1", port: 4321 },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      // Vault notes reference media as `Attachments/...` regardless of where
      // the note lives, so resolve those paths from the vault root.
      alias: {
        Attachments: resolve(contentRoot, "Attachments"),
      },
    },
    server: { strictPort: true },
  },
  integrations: [
    mdx(),
    // Preview builds are review artifacts, not public releases: omit the
    // sitemap entirely so no URL (drafts included) is announced anywhere.
    ...(PREVIEW
      ? []
      : [
          sitemap({
            filter: (page) =>
              !/\/posts\/[^/]+\/[^/]+\/?$/.test(page) &&
              !/\/authors\/[^/]+\/?$/.test(page) &&
              !page.includes("/tags/"),
          }),
        ]),
  ],
  markdown: {
    syntaxHighlight: false,
    processor: satteri({
      features: { directive: true, math: true, rawHtml: true },
      mdastPlugins: [
        remarkObsidianAttachments,
        remarkMermaid,
        remarkReadingTime,
        calloutDirective,
        inlineExpressiveCode,
        temmlMath,
      ],
      hastPlugins: [
        externalLinks,
        blockExpressiveCode,
        rehypeTableScroll,
        bjjNoteLinks(BASE_PATH),
        rehypeBasePath(BASE_PATH),
        headingNamespace,
        headingAnchors,
      ],
    }),
  },
})
