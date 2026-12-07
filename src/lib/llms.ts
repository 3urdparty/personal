/**
 * Formatting for `/llms.txt` (#20): a plain-text, Markdown-formatted index
 * of the site's key pages so AI crawlers can find content without parsing
 * navigation and scripts out of the HTML. Follows llmstxt.org loosely:
 * an H1 title, a blockquote summary, then headed sections of Markdown
 * links with one-line descriptions.
 */

export type LlmsLink = {
  title: string
  url: string
  description?: string
}

export type LlmsSection = {
  title: string
  links: LlmsLink[]
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim()
}

export function generateLlmsTxt(opts: {
  title: string
  description: string
  sections: LlmsSection[]
}): string {
  const lines = [
    `# ${oneLine(opts.title)}`,
    "",
    `> ${oneLine(opts.description)}`,
  ]

  for (const section of opts.sections) {
    if (section.links.length === 0) continue
    lines.push("", `## ${oneLine(section.title)}`, "")
    for (const link of section.links) {
      const description = link.description?.trim()
        ? `: ${oneLine(link.description)}`
        : ""
      lines.push(`- [${oneLine(link.title)}](${link.url})${description}`)
    }
  }

  return `${lines.join("\n")}\n`
}
