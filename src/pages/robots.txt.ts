import type { APIRoute } from "astro"
import { isDraftPreviewBuild } from "@/lib/preview"
import { withBase } from "@/utils/path"

export const GET: APIRoute = ({ site }) => {
  // A draft-preview artifact is for local/PR review only; keep it out of
  // indexes if it is ever hosted somewhere reachable.
  if (isDraftPreviewBuild) {
    return new Response("User-agent: *\nDisallow: /\n")
  }
  const sitemap = new URL(withBase("/sitemap-index.xml"), site)
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap.href}\n`)
}
