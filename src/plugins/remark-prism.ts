import { runHighlighterWithAstro } from "@astrojs/prism/dist/highlighter"
import { defineMdastPlugin } from "satteri"

/**
 * Opt-in Prism highlighting for individual code blocks (#2).
 *
 * Expressive Code remains the default highlighter for fenced blocks
 * (see src/lib/expressive-code). A fence whose language starts with
 * `prism` — ```prism:python, or plain ```prism for plaintext — is
 * rendered with Prism instead (via @astrojs/prism, the same highlighter
 * Astro's own `syntaxHighlight: "prism"` uses), producing standard
 * `<pre class="language-x"><code>` markup with token spans styled by
 * src/styles/prism.css.
 *
 * Prism's token-span output also keeps the Expressive Code HAST plugin
 * from re-rendering the block: it only claims `<pre>` elements whose
 * `<code>` has a single text child. The trailing marker comment covers
 * tokenless (plaintext) output, which would otherwise look claimable.
 */

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

export const remarkPrism = defineMdastPlugin({
  name: "prism",
  async code(node) {
    const langTag = node.lang?.toLowerCase() ?? ""
    if (!langTag.startsWith("prism")) return

    const lang = langTag.slice("prism".length).replace(/^:/, "") || "plaintext"
    const { classLanguage, html } = await runHighlighterWithAstro(
      lang,
      node.value,
    )
    const title = node.meta?.trim()
    return {
      rawHtml: `<pre class="${classLanguage} prism-block"${title ? ` title="${escapeHtml(title)}"` : ""} data-language="${escapeHtml(lang)}"><code class="${classLanguage}">${html}</code><!-- prism --></pre>`,
    }
  },
})
