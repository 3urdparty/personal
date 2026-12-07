import { basename, resolve } from "node:path"
import type { AstroIntegration } from "astro"
import { defineConfig } from "astro/config"
import icon from "astro-icon"
import mdx from "@astrojs/mdx"
import partytown from "@astrojs/partytown"
import pagefind from "astro-pagefind"
import sitemap from "@astrojs/sitemap"
import { satteri } from "@astrojs/markdown-satteri"
import tailwindcss from "@tailwindcss/vite"
import { inlineExpressiveCode } from "./src/lib/expressive-code"
import { temmlMath } from "./src/lib/math"
import { calloutDirective } from "./src/lib/callout"
import { externalLinks } from "./src/lib/external-links"
import { headingNamespace } from "./src/lib/heading-namespace"
import { headingAnchors } from "./src/lib/heading-anchors"
import { rehypeBasePath } from "./src/plugins/rehype-base-path"
import { rehypeTableScroll } from "./src/plugins/rehype-table-scroll"
import { bjjNoteLinks } from "./src/plugins/bjj-note-links"
import { remarkMermaid } from "./src/plugins/remark-mermaid"
import { remarkPrism } from "./src/plugins/remark-prism"
import { remarkYouTube } from "./src/plugins/remark-youtube"
import { remarkExpressiveCode } from "./src/plugins/remark-expressive-code"
import { remarkObsidianAttachments } from "./src/plugins/remark-obsidian-attachments"
import { remarkReadingTime } from "./src/plugins/remark-reading-time"
import { contentRoot } from "./src/lib/content-root"
import { exportExcalidrawDiagrams } from "./src/lib/excalidraw/export"
import { isExcalidrawFilename } from "./src/lib/excalidraw/parse"
import { parsePreviewFlag } from "./src/lib/preview"

const BASE_PATH = process.env.BASE_PATH || "/"
const PREVIEW = parsePreviewFlag(process.env.PREVIEW)

// Vault Excalidraw drawings are pre-exported (official-exporter PNGs,
// SVG fallback) before anything bundles them (#1, #60). Runs on every
// build (including the deploy workflow's direct `astro build`) and at
// dev-server startup; unchanged drawings are skipped by mtime, and dev
// edits reload the page.
function excalidrawExport(): AstroIntegration {
  const generate = async () => {
    try {
      const result = await exportExcalidrawDiagrams({
        vaultRoot: contentRoot,
        outDir: resolve(process.cwd(), "public/excalidraw"),
      })
      if (result.failures.length > 0) {
        console.warn(
          `[excalidraw] ${result.failures.length} drawing(s) failed to export: ${result.failures.join(", ")}`,
        )
      }
    } catch (error) {
      console.warn("[excalidraw] export failed:", error)
    }
  }
  return {
    name: "excalidraw-export",
    hooks: {
      // Generate at config:setup so files exist before any Markdown
      // transform resolves embed URLs; build:start is an idempotent
      // safety net. (playwright/esbuild are static imports in
      // export.ts, so they are already loaded with the config graph.)
      "astro:config:setup": generate,
      "astro:build:start": generate,
      "astro:server:setup": async ({ server }) => {
        await generate()
        server.watcher.on("change", (file) => {
          if (isExcalidrawFilename(basename(file))) {
            void generate().then(() =>
              server.ws.send({ type: "full-reload", path: "*" }),
            )
          }
        })
      },
    },
  }
}

export default defineConfig({
  site: "https://3urdparty.github.io",
  base: BASE_PATH,
  compressHTML: true,
  prefetch: { prefetchAll: true },
  // Content Security Policy delivered via <meta> (GitHub Pages cannot
  // set response headers), with Astro-generated hashes for the inline
  // scripts/styles it emits (#11). script-src/style-src resources are
  // merged into Astro's generated directives alongside those hashes:
  // jsDelivr (runtime Mermaid), gc.zgo.at (GoatCounter via Partytown),
  // giscus.app (comments client). style-src allows inline style
  // attributes (Expressive Code token colors) via 'unsafe-inline'.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data: blob: https://i.ytimg.com https://avatars.githubusercontent.com https://*.goatcounter.com",
        "media-src 'self' blob:",
        "font-src 'self'",
        "connect-src 'self' https://gc.zgo.at https://*.goatcounter.com https://cdn.jsdelivr.net",
        "frame-src 'self' https://giscus.app https://www.youtube-nocookie.com https://www.youtube.com",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "manifest-src 'self'",
      ],
      scriptDirective: {
        resources: [
          "'self'",
          "https://cdn.jsdelivr.net",
          "https://gc.zgo.at",
          "https://giscus.app",
        ],
      },
      styleDirective: {
        resources: ["'self'", "'unsafe-inline'"],
      },
    },
  },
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
    excalidrawExport(),
    // Icons via astro-icon (#7): existing filled SVGs in
    // src/assets/icons form the local collection (bare names), with
    // Lucide available for generic icons (only bundled ones listed).
    icon({
      iconDir: "src/assets/icons",
      include: { lucide: ["chevron-down"] },
    }),
    // Third-party scripts marked type="text/partytown" (currently the
    // GoatCounter analytics tag) run in a web worker off the main
    // thread (#8). First-party/inline scripts and Giscus (needs
    // main-thread iframe/postMessage handling) stay on the main thread.
    partytown(),
    pagefind(),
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
        remarkPrism,
        remarkYouTube,
        remarkExpressiveCode,
        remarkReadingTime,
        calloutDirective,
        inlineExpressiveCode,
        temmlMath,
      ],
      hastPlugins: [
        externalLinks,
        rehypeTableScroll,
        bjjNoteLinks(BASE_PATH),
        rehypeBasePath(BASE_PATH),
        headingNamespace,
        headingAnchors,
      ],
    }),
  },
})
