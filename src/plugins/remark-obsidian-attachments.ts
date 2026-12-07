import { existsSync, readdirSync } from "node:fs"
import {
  basename,
  dirname,
  extname,
  join,
  relative,
  resolve,
  sep,
} from "node:path"
import { fileURLToPath } from "node:url"
import type { Image, Link, Text } from "mdast"
import { defineMdastPlugin, type MdastVisitorContext } from "satteri"
import { contentRoot } from "../lib/content-root"
import { excalidrawStem } from "../lib/excalidraw/parse"
import { renderDisplayMath, renderInlineMath } from "../lib/math"
import { slugifySegment } from "../lib/related"
const attachmentRoots = [
  resolve(contentRoot, "Attachments/Media"),
  resolve(contentRoot, "Attachments"),
]
const imageExtensions = new Set([
  ".avif",
  ".gif",
  ".jpeg",
  ".jpg",
  ".png",
  ".svg",
  ".webp",
])
const videoExtensions = new Set([".mov", ".mp4", ".m4v", ".webm"])
const pdfExtensions = new Set([".pdf"])
const noteExtensions = new Set(["", ".md", ".mdx"])

const encodePath = (path: string) =>
  path
    .split(sep)
    .map((part) => encodeURIComponent(part))
    .join("/")

const decodePath = (path: string) => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

const insideContent = (path: string) =>
  path === contentRoot || path.startsWith(`${contentRoot}${sep}`)

function filesIn(directory: string): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name))
}

function resolveAttachment(reference: string, source: string) {
  const decoded = decodePath(reference).replace(/^[/\\]+/, "")
  const candidates = [
    resolve(dirname(source), decoded),
    resolve(contentRoot, decoded),
    ...attachmentRoots.map((root) => resolve(root, decoded)),
  ]
  const direct = candidates.find(
    (candidate) => insideContent(candidate) && existsSync(candidate),
  )
  if (direct) return direct

  const wanted = basename(decoded).toLowerCase()
  return attachmentRoots
    .flatMap(filesIn)
    .find((path) => basename(path).toLowerCase() === wanted)
}

function resolveNote(reference: string, source: string) {
  const decoded = decodePath(reference)
  const extension = extname(decoded).toLowerCase()
  if (!noteExtensions.has(extension)) return

  const withoutExtension = extension
    ? decoded.slice(0, -extension.length)
    : decoded
  const vaultPath = withoutExtension.replace(/^[/\\]+/, "")
  const candidates = [
    resolve(dirname(source), decoded),
    resolve(dirname(source), `${withoutExtension}.md`),
    resolve(dirname(source), `${withoutExtension}.mdx`),
    resolve(contentRoot, vaultPath),
    resolve(contentRoot, `${vaultPath}.md`),
    resolve(contentRoot, `${vaultPath}.mdx`),
  ]
  const direct = candidates.find(
    (candidate) => insideContent(candidate) && existsSync(candidate),
  )
  if (direct) return direct

  const wanted = basename(withoutExtension).toLowerCase()
  return filesIn(contentRoot).find((path) => {
    const pathExtension = extname(path).toLowerCase()
    return (
      (pathExtension === ".md" || pathExtension === ".mdx") &&
      basename(path, pathExtension).toLowerCase() === wanted
    )
  })
}

const slugPart = (part: string) =>
  part
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

function noteUrl(path: string) {
  const relativePath = relative(contentRoot, path).replaceAll(sep, "/")
  const parts = relativePath.replace(/\.mdx?$/i, "").split("/")

  if (parts[0] === "Wiki") {
    const route = parts.slice(1).map(slugPart)
    if (route.at(-1) === "index") route.pop()
    if (route.length > 1 && route.at(-1) === route.at(-2)) route.pop()
    return `/subjects/${route.join("/")}/`
  }

  if (parts[0] === "Blog") {
    const route = parts.slice(1).map(slugPart)
    if (route.at(-1) === "index") route.pop()
    return `/posts/${route.join("/")}/`
  }

  if (parts[0] === "Projects" && parts.length >= 3) {
    const project = parts[1]
    const logsIndex = parts.indexOf("logs")
    if (logsIndex !== -1) {
      const log = parts
        .slice(logsIndex + 1)
        .map(slugPart)
        .join("/")
      return `/projects/${project}/logs/${log}/`
    }
    return `/projects/${project}/`
  }
}

function splitTarget(value: string) {
  const [pathAndHeading, ...options] = value.split("|")
  const [path, heading] = pathAndHeading.split("#", 2)
  return {
    path: path.trim(),
    heading: heading?.trim(),
    options: options.map((option) => option.trim()).filter(Boolean),
  }
}

function imageDetails(value: string) {
  const { path, options } = splitTarget(value)
  const widthOption = options.find((option) => /^\d+$/.test(option))
  const altOption = options.find((option) => !/^\d+$/.test(option))
  return {
    path,
    alt: altOption ?? basename(path, extname(path)).replaceAll("-", " "),
    width: widthOption ? Number(widthOption) : undefined,
  }
}

const imageData = (width?: number) =>
  width ? { hProperties: { width } } : undefined

const attachmentUrl = (target: string, source: string) =>
  encodePath(relative(dirname(source), target))

function componentEmbed(name: string, component: string, title?: string) {
  const titleProp = title ? ` title={${JSON.stringify(title)}}` : ""
  return `<${component} name={${JSON.stringify(basename(name))}}${titleProp} />`
}

const isExcalidrawName = (path: string) => /\.excalidraw(?:\.md)?$/i.test(path)

/** Resolve an Excalidraw embed, tolerating wiki links without the `.md`. */
function resolveExcalidraw(reference: string, source: string) {
  return (
    resolveAttachment(reference, source) ??
    resolveAttachment(
      `${reference.replace(/\.excalidraw$/i, ".excalidraw.md")}`,
      source,
    )
  )
}

function explicitWikiAlt(value: string): string | undefined {
  return splitTarget(value).options.find((option) => !/^\d+$/.test(option))
}

// Generated Excalidraw SVGs live at stable public URLs
// (`/excalidraw/<stem>.svg`, exported from the vault at build time —
// see src/lib/excalidraw/export.ts), so the Markdown path can reference
// them deterministically; rehypeBasePath prefixes the site base. The
// MDX component uses the same URLs.
export function resolveExcalidrawAssetUrl(
  targetPath: string,
  publicDir: string = resolve(process.cwd(), "public/excalidraw"),
): string | undefined {
  const stem = slugifySegment(excalidrawStem(basename(targetPath)))
  if (existsSync(join(publicDir, `${stem}.png`)))
    return `/excalidraw/${stem}.png`
  return existsSync(join(publicDir, `${stem}.svg`))
    ? `/excalidraw/${stem}.svg`
    : undefined
}

const escapeAttr = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

/**
 * Plain-Markdown fallback for Excalidraw embeds (#1 follow-up): real
 * vault notes are mostly `.md`, where Astro components are unavailable,
 * so emit a lazy `<img>` pointing at the generated SVG asset instead
 * of leaving the wiki markup literal in the page.
 */
function excalidrawImgHtml(
  targetPath: string,
  alt: string,
  width?: number,
): string | null {
  const url = resolveExcalidrawAssetUrl(targetPath)
  if (!url) return null
  const widthAttr = width ? ` width="${width}"` : ""
  return `<img src="${url}" alt="${escapeAttr(alt)}"${widthAttr} loading="lazy">`
}

/**
 * Excalidraw embeds swallowed into math nodes (#1 follow-up): with the
 * parser's math feature on, an unmatched `$` earlier in a note turns
 * following paragraphs into inlineMath/math values, so text/image
 * visitors never see the embeds (they rendered literally). Split such
 * values around resolved embeds, render the math segments with Temml
 * (as temmlMath would), and splice in the embed HTML.
 */
function excalidrawEmbedHtmlFromMath(
  value: string,
  source: string,
  sourceFormat: string | undefined,
  display: boolean,
): string | null {
  if (!/excalidraw/i.test(value)) return null
  const renderMath = display ? renderDisplayMath : renderInlineMath
  const embedRe =
    /(!?)\[\[([^\]]*?\.excalidraw(?:\.md)?(?:\|[^\]]*)?)\]\]|!\[([^\]]*)\]\(([^)]*?\.excalidraw(?:\.md)?[^)]*)\)/gi

  type Segment = { start: number; end: number; html: string }
  const segments: Segment[] = []
  for (const match of value.matchAll(embedRe)) {
    const isWiki = match[2] !== undefined
    const details = isWiki
      ? imageDetails(match[2])
      : imageDetails(`${match[4]}|${match[3] ?? ""}`)
    const target = isExcalidrawName(details.path)
      ? resolveExcalidraw(details.path, source)
      : null
    if (!target) continue
    const html =
      sourceFormat === "mdx"
        ? componentEmbed(
            target,
            "ExcalidrawDiagram",
            isWiki ? explicitWikiAlt(match[2]) : match[3]?.trim() || undefined,
          )
        : excalidrawImgHtml(target, details.alt, details.width)
    if (html) {
      segments.push({
        start: match.index,
        end: match.index + match[0].length,
        html,
      })
    }
  }
  if (segments.length === 0) return null

  let html = ""
  let cursor = 0
  for (const segment of segments) {
    html += renderMath(value.slice(cursor, segment.start))
    html += segment.html
    cursor = segment.end
  }
  html += renderMath(value.slice(cursor))
  return html
}

const headingFragment = (heading?: string) =>
  heading ? `#${slugPart(heading)}` : ""

function replaceWikiMarkup(node: Readonly<Text>, ctx: MdastVisitorContext) {
  if (!node.value.includes("[[") || !ctx.fileURL) return
  const source = fileURLToPath(ctx.fileURL)
  const onlyToken = node.value.match(/^(!?)\[\[([^\]]+)\]\]$/)

  if (onlyToken?.[1]) {
    const details = imageDetails(onlyToken[2])
    const excalidrawTarget = isExcalidrawName(details.path)
      ? resolveExcalidraw(details.path, source)
      : null
    if (excalidrawTarget) {
      if (ctx.sourceFormat === "mdx") {
        return {
          raw: componentEmbed(
            excalidrawTarget,
            "ExcalidrawDiagram",
            explicitWikiAlt(onlyToken[2]),
          ),
        }
      }
      const img = excalidrawImgHtml(
        excalidrawTarget,
        details.alt,
        details.width,
      )
      if (img) return { raw: img }
    }
    const target = resolveAttachment(details.path, source)
    if (target) {
      const extension = extname(target).toLowerCase()

      if (imageExtensions.has(extension)) {
        return {
          type: "image",
          url: attachmentUrl(target, source),
          alt: details.alt,
          title: null,
          data: imageData(details.width),
        } satisfies Image
      }

      if (videoExtensions.has(extension) && ctx.sourceFormat === "mdx") {
        return { raw: componentEmbed(target, "AttachmentVideo", details.alt) }
      }

      if (pdfExtensions.has(extension) && ctx.sourceFormat === "mdx") {
        return { raw: componentEmbed(target, "AttachmentPdf", details.alt) }
      }
    } else {
      const note = resolveNote(details.path, source)
      const url = note ? noteUrl(note) : undefined
      if (url) {
        return {
          type: "link",
          url,
          title: null,
          children: [{ type: "text", value: details.alt }],
        } satisfies Link
      }
    }
  }

  const replaced = node.value.replace(
    /(!?)\[\[([^\]]+)\]\]/g,
    (original, embed: string, value: string) => {
      const { path, heading, options } = splitTarget(value)

      if (embed) {
        const details = imageDetails(value)
        const excalidrawTarget = isExcalidrawName(details.path)
          ? resolveExcalidraw(details.path, source)
          : null
        if (excalidrawTarget) {
          if (ctx.sourceFormat === "mdx") {
            return componentEmbed(
              excalidrawTarget,
              "ExcalidrawDiagram",
              explicitWikiAlt(value),
            )
          }
          const img = excalidrawImgHtml(
            excalidrawTarget,
            details.alt,
            details.width,
          )
          if (img) return img
        }
        const target = resolveAttachment(details.path, source)
        if (target) {
          const extension = extname(target).toLowerCase()
          if (imageExtensions.has(extension)) {
            const alt = details.alt.replace(/[\[\]]/g, "")
            return `![${alt}](${attachmentUrl(target, source)})`
          }
          if (videoExtensions.has(extension) && ctx.sourceFormat === "mdx") {
            return componentEmbed(target, "AttachmentVideo", details.alt)
          }
          if (pdfExtensions.has(extension) && ctx.sourceFormat === "mdx") {
            return componentEmbed(target, "AttachmentPdf", details.alt)
          }
        } else {
          const note = resolveNote(details.path, source)
          const url = note ? noteUrl(note) : undefined
          if (url) return `[${details.alt}](${url})`
        }
        return original
      }

      const target = resolveNote(path, source)
      const url = target ? noteUrl(target) : undefined
      if (!url) return options[0] ?? path
      const label = (options[0] ?? heading ?? path).replace(/[\[\]]/g, "")
      return `[${label}](${url}${headingFragment(heading)})`
    },
  )

  if (replaced !== node.value) return { raw: replaced }
}

export const remarkObsidianAttachments = defineMdastPlugin({
  name: "obsidian-vault-content",
  text: replaceWikiMarkup,
  image(node, ctx) {
    if (!ctx.fileURL) return
    const [rawPath, fragment] = node.url.split("#", 2)
    if (!rawPath || /^(?:[a-z]+:|#)/i.test(rawPath)) return

    const source = fileURLToPath(ctx.fileURL)

    const excalidrawTarget = isExcalidrawName(rawPath)
      ? resolveExcalidraw(rawPath, source)
      : null
    if (excalidrawTarget) {
      if (ctx.sourceFormat === "mdx") {
        return {
          raw: componentEmbed(
            excalidrawTarget,
            "ExcalidrawDiagram",
            node.alt?.trim() ? node.alt : undefined,
          ),
        }
      }
      const details = imageDetails(`${rawPath}|${node.alt ?? ""}`)
      const img = excalidrawImgHtml(
        excalidrawTarget,
        node.alt?.trim()
          ? details.alt
          : basename(rawPath, extname(rawPath)).replaceAll("-", " "),
        details.width,
      )
      if (img) return { rawHtml: img }
    }

    const target = resolveAttachment(rawPath, source)
    if (!target) {
      const note = resolveNote(rawPath, source)
      const url = note ? noteUrl(note) : undefined
      if (!url) return
      return {
        type: "link",
        url: `${url}${headingFragment(fragment)}`,
        title: null,
        children: [
          {
            type: "text",
            value: node.alt || basename(rawPath, extname(rawPath)),
          },
        ],
      } satisfies Link
    }
    const extension = extname(target).toLowerCase()
    const details = imageDetails(`${rawPath}|${node.alt ?? ""}`)

    if (videoExtensions.has(extension) && ctx.sourceFormat === "mdx") {
      return { raw: componentEmbed(target, "AttachmentVideo", details.alt) }
    }

    if (pdfExtensions.has(extension) && ctx.sourceFormat === "mdx") {
      return { raw: componentEmbed(target, "AttachmentPdf", details.alt) }
    }

    if (!imageExtensions.has(extension)) return
    ctx.setProperty(
      node,
      "url",
      `${attachmentUrl(target, source)}${fragment ? `#${fragment}` : ""}`,
    )
    ctx.setProperty(node, "alt", details.alt)
    if (details.width) {
      ctx.setProperty(node, "data", imageData(details.width) ?? null)
    }
  },
  link(node: Readonly<Link>, ctx) {
    if (!ctx.fileURL) return
    const [rawPath, heading] = node.url.split("#", 2)
    if (!rawPath || /^(?:[a-z]+:|\/|#)/i.test(rawPath)) return
    const target = resolveNote(rawPath, fileURLToPath(ctx.fileURL))
    const url = target ? noteUrl(target) : undefined
    if (url) ctx.setProperty(node, "url", `${url}${headingFragment(heading)}`)
  },
  inlineMath(node, ctx) {
    if (!ctx.fileURL) return
    const html = excalidrawEmbedHtmlFromMath(
      node.value,
      fileURLToPath(ctx.fileURL),
      ctx.sourceFormat,
      false,
    )
    if (html) return { type: "html", value: html }
  },
  math(node, ctx) {
    if (!ctx.fileURL) return
    const inner = excalidrawEmbedHtmlFromMath(
      node.value,
      fileURLToPath(ctx.fileURL),
      ctx.sourceFormat,
      true,
    )
    if (inner)
      return { type: "html", value: `<math-display>${inner}</math-display>` }
  },
})
