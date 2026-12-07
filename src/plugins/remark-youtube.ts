import { defineMdastPlugin } from "satteri"
import { extractYouTubeId } from "../lib/youtube"

/**
 * Auto-convert standalone YouTube links to embeds (#4).
 *
 * A paragraph consisting solely of a YouTube link (or bare URL text)
 * becomes an embed: the astro-embed `<YouTube>` lite facade in MDX
 * (wired into the components maps of content pages), or a
 * youtube-nocookie iframe in plain Markdown, where Astro components
 * are unavailable. Inline links within prose stay links.
 */

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

function linkText(children: { type: string; value?: string }[]): string {
  return children
    .map((child) => (child.type === "text" ? (child.value ?? "") : ""))
    .join("")
    .trim()
}

export const remarkYouTube = defineMdastPlugin({
  name: "youtube-embed",
  paragraph(node, ctx) {
    if (node.children.length !== 1) return
    const child = node.children[0]

    let id: string | null = null
    let title: string | undefined
    if (child.type === "link") {
      id = extractYouTubeId(child.url)
      const text = linkText(child.children)
      if (text && text !== child.url) title = text
    } else if (child.type === "text") {
      const text = child.value.trim()
      if (/\s/.test(text)) return
      id = extractYouTubeId(text)
    } else {
      return
    }
    if (!id) return

    if (ctx.sourceFormat === "mdx") {
      const titleProp = title ? ` title={${JSON.stringify(title)}}` : ""
      return { rawHtml: `<YouTube id="${id}"${titleProp} />` }
    }

    const label = escapeHtml(title ?? "YouTube video")
    return {
      rawHtml: `<div class="youtube-embed"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${label}" loading="lazy" allowfullscreen></iframe></div>`,
    }
  },
})
