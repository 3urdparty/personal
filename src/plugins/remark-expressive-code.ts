import { toHtml } from "hast-util-to-html"
import { defineMdastPlugin } from "satteri"
import { ExpressiveCodeBlock } from "satteri-expressive-code"
import { ecRenderer } from "../lib/expressive-code/config"

/**
 * Render fenced code blocks with Expressive Code at the mdast stage (#9).
 *
 * This replaces satteri-expressive-code's HAST plugin: in this
 * pipeline the HAST plugin reads the language from `code.data.lang`,
 * which Satteri's conversion does not populate (it emits only a
 * `language-*` className and drops fence meta), so every block reached
 * EC as plaintext — no syntax colors, no titles, no diff/marker
 * processing. Rendering here, from the mdast node, keeps lang/meta
 * intact: themes, line numbers, collapsible sections, text markers
 * (ins/del/mark, diff syntax), frames with the copy-to-clipboard
 * button, and the per-block styles/scripts EC expects.
 *
 * Mermaid and Prism fences are handled by earlier plugins (and skipped
 * here defensively). Per-block styles are inlined here; base/theme
 * styles and EC's JS modules are injected once per page as proper HAST
 * nodes by rehype-expressive-code (raw `<script>` markup corrupts the
 * modules in the MDX pipeline).
 */

export const remarkExpressiveCode = defineMdastPlugin({
  name: "expressive-code",
  async code(node, ctx) {
    if (node.lang === "mermaid") return
    if (node.lang?.toLowerCase().startsWith("prism")) return
    const astro = ctx.data.astro
    if (astro) astro.frontmatter.hasExpressiveCode = true

    const { ec } = await ecRenderer
    const block = new ExpressiveCodeBlock({
      code: node.value.replace(/\t/g, "  "),
      language: node.lang ?? "",
      meta: node.meta ?? "",
    })
    const { renderedGroupAst, styles } = await ec.render(block)
    const html = toHtml(
      renderedGroupAst as unknown as Parameters<typeof toHtml>[0],
    )

    const styleTags = [...styles]
      .filter(Boolean)
      .map((css: string) => `<style>${css}</style>`)
      .join("")

    return { rawHtml: `${styleTags}${html}` }
  },
})
