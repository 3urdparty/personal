/**
 * Extract a YouTube video id from a URL or bare id (#4). Accepts the
 * common forms: watch, youtu.be short links, Shorts, embeds, live, and
 * protocol-less variants. Returns null for anything else.
 */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim()
  if (VIDEO_ID.test(trimmed)) return trimmed

  let urlText = trimmed
  if (!/^https?:\/\//i.test(urlText)) {
    if (!/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(urlText)) {
      return null
    }
    urlText = `https://${urlText}`
  }

  let url: URL
  try {
    url = new URL(urlText)
  } catch {
    return null
  }

  const host = url.hostname.toLowerCase().replace(/^(?:www\.|m\.|music\.)/, "")
  let id: string | null = null
  if (host === "youtu.be") {
    id = url.pathname.split("/").filter(Boolean)[0] ?? null
  } else if (host === "youtube.com") {
    if (url.pathname === "/watch") {
      id = url.searchParams.get("v")
    } else {
      const [section, videoId] = url.pathname.split("/").filter(Boolean)
      if (section && ["shorts", "embed", "live", "v"].includes(section)) {
        id = videoId ?? null
      }
    }
  }

  return id && VIDEO_ID.test(id) ? id : null
}
