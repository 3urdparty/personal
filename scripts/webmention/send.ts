import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import {
  extractOutboundLinks,
  findWebmentionEndpoint,
} from "../../src/lib/webmention"

/**
 * Send outgoing webmentions for links in the built site (#6).
 *
 * Walks the built HTML, extracts external links per page, discovers
 * each target's webmention endpoint (HTTP Link header first, then
 * `<link rel="webmention">` in the HTML), and POSTs `source`+`target`
 * per the IndieWeb protocol. Targets without an endpoint are skipped;
 * per-link failures are logged and never fail the run, so a third-party
 * outage cannot break a deploy. Receivers de-duplicate by
 * source+target, so re-running after each deploy is safe.
 *
 *   bun run webmention:send -- --site-url https://example.com --dist dist
 */

const TIMEOUT_MS = 10_000

export function parseLinkHeaderEndpoint(
  header: string | null,
  baseUrl: string,
): string | null {
  if (!header) return null
  for (const match of header.matchAll(/<([^>]+)>;([^,]*)/g)) {
    const rel = match[2].match(/rel="?([^";]+)"?/)?.[1] ?? ""
    if (!rel.toLowerCase().split(/\s+/).includes("webmention")) continue
    try {
      return new URL(match[1], baseUrl).href
    } catch {
      return null
    }
  }
  return null
}

export async function discoverEndpoint(
  targetUrl: string,
): Promise<string | null> {
  try {
    const response = await fetch(targetUrl, {
      headers: { accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return null
    const fromHeader = parseLinkHeaderEndpoint(
      response.headers.get("link"),
      targetUrl,
    )
    if (fromHeader) return fromHeader
    return findWebmentionEndpoint(await response.text(), targetUrl)
  } catch {
    return null
  }
}

export async function sendWebmention(
  source: string,
  target: string,
  endpoint: string,
): Promise<boolean> {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ source, target }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    return response.ok
  } catch {
    return false
  }
}

export async function sendWebmentionsForPage(
  sourceUrl: string,
  html: string,
): Promise<{ sent: number; skipped: number; failed: number }> {
  let sent = 0
  let skipped = 0
  let failed = 0
  for (const target of extractOutboundLinks(html, sourceUrl)) {
    const endpoint = await discoverEndpoint(target)
    if (!endpoint) {
      skipped++
      continue
    }
    if (await sendWebmention(sourceUrl, target, endpoint)) {
      sent++
      console.log(`sent: ${sourceUrl} -> ${target}`)
    } else {
      failed++
      console.error(`failed: ${sourceUrl} -> ${target} via ${endpoint}`)
    }
  }
  return { sent, skipped, failed }
}

function htmlFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = join(dir, entry.name)
      return entry.isDirectory()
        ? htmlFiles(full)
        : entry.name.endsWith(".html")
          ? [full]
          : []
    })
    .sort()
}

async function main() {
  const args = process.argv.slice(2)
  const argValue = (flag: string) =>
    args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined
  const distDir = argValue("--dist") ?? "dist"
  const siteUrl = (
    argValue("--site-url") ??
    process.env.SITE_URL ??
    "https://3urdparty.github.io/personal"
  ).replace(/\/$/, "")

  const totals = { sent: 0, skipped: 0, failed: 0 }
  for (const file of htmlFiles(distDir)) {
    const relativePath = relative(distDir, file).replaceAll("\\", "/")
    const pagePath = relativePath.endsWith("/index.html")
      ? relativePath.slice(0, -"index.html".length)
      : relativePath === "index.html"
        ? ""
        : relativePath
    const sourceUrl = `${siteUrl}/${pagePath}`
    const html = readFileSync(file, "utf8")
    const result = await sendWebmentionsForPage(sourceUrl, html)
    totals.sent += result.sent
    totals.skipped += result.skipped
    totals.failed += result.failed
  }
  console.log(
    `Webmentions: ${totals.sent} sent, ${totals.skipped} targets without endpoints, ${totals.failed} failed`,
  )
}

if (import.meta.main) {
  await main()
}
