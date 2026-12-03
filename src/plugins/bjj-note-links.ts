import { defineHastPlugin } from "satteri"
import { fileURLToPath } from "node:url"
import { existsSync } from "node:fs"
import { noteUrl } from "../lib/movement/game-plan"

/** Keep source-relative links useful in Markdown and on the generated website. */
export function bjjNoteLinks(base: string) {
  return defineHastPlugin({
    name: "bjj-note-links",
    element: [
      {
        filter: ["a"],
        visit(node, ctx) {
          if (!ctx.fileURL) return
          const source = fileURLToPath(ctx.fileURL)
          const marker = "/src/content/Wiki/BJJ/"
          if (!source.includes(marker)) return
          const href = node.properties.href
          if (
            typeof href !== "string" ||
            !/^(?![a-z]+:|\/|#).*\.mdx?(?:#.*)?$/.test(href)
          )
            return
          const target = new URL(href, ctx.fileURL)
          const targetPath = fileURLToPath(target)
          if (!targetPath.includes(marker) || !existsSync(targetPath))
            throw new Error(`${source}: Broken BJJ note link: ${href}`)
          ctx.setProperty(
            node,
            "href",
            noteUrl(targetPath.split(marker)[1], base) + target.hash,
          )
        },
      },
    ],
  })
}
