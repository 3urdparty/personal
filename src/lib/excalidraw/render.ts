import type { ExcalidrawElement, ExcalidrawScene } from "./parse"

/**
 * Render an Excalidraw scene to a standalone SVG string (#1).
 *
 * This is a clean vector rendering, not a hand-drawn imitation: the
 * sketchy `roughness` wobble is intentionally dropped, while colors,
 * opacity, stroke styles, rotation, arrowheads, bound-shape geometry
 * (points are stored relative to each element), and text layout are
 * preserved. A white background is baked in so dark authored strokes stay
 * legible in the site's dark theme.
 */

export type ResolvedImage = {
  href: string
  width?: number
  height?: number
}

export type ImageResolver = (fileId: string) => ResolvedImage | null

const FONT_STACKS: Record<string, string> = {
  "1": "'Virgil', 'Segoe Print', cursive",
  "2": "Helvetica, Arial, sans-serif",
  "3": "'Cascadia Code', Consolas, monospace",
}

function fontStack(family: ExcalidrawElement["fontFamily"]): string {
  return (
    FONT_STACKS[String(family ?? "")] ??
    "'Excalifont', 'Comic Sans MS', cursive"
  )
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function num(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function strokeOf(el: ExcalidrawElement): string | null {
  const color = el.strokeColor
  return !color || color === "transparent" ? null : color
}

function fillOf(
  el: ExcalidrawElement,
  hatchId: (color: string) => string,
): string | null {
  const color = el.backgroundColor
  if (!color || color === "transparent") return null
  return el.fillStyle === "hachure" || el.fillStyle === "cross-hatch"
    ? `url(#${hatchId(color)})`
    : color
}

function dashOf(el: ExcalidrawElement): string | null {
  const width = el.strokeWidth ?? 2
  if (el.strokeStyle === "dashed") return `${num(width * 4)} ${num(width * 3)}`
  if (el.strokeStyle === "dotted")
    return `${num(width * 0.1)} ${num(width * 2)}`
  return null
}

function commonAttrs(
  el: ExcalidrawElement,
  hatchId: (color: string) => string,
  extra: Record<string, string | null> = {},
): string {
  const stroke = strokeOf(el)
  const width = el.strokeWidth ?? 2
  const attrs: Record<string, string | null> = {
    fill: fillOf(el, hatchId),
    stroke,
    "stroke-width": stroke ? String(width) : null,
    "stroke-dasharray": stroke ? dashOf(el) : null,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    opacity: el.opacity === undefined ? null : String(el.opacity / 100),
    ...extra,
  }
  return Object.entries(attrs)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => ` ${k}="${escapeXml(v as string)}"`)
    .join("")
}

function rotateTransform(el: ExcalidrawElement): string {
  if (!el.angle) return ""
  const degrees = (el.angle * 180) / Math.PI
  const cx = el.x + el.width / 2
  const cy = el.y + el.height / 2
  return ` transform="rotate(${num(degrees)} ${num(cx)} ${num(cy)})"`
}

function rotatedCorners(el: ExcalidrawElement): [number, number][] {
  const corners: [number, number][] = [
    [el.x, el.y],
    [el.x + el.width, el.y],
    [el.x + el.width, el.y + el.height],
    [el.x, el.y + el.height],
  ]
  if (!el.angle) return corners
  const cx = el.x + el.width / 2
  const cy = el.y + el.height / 2
  const cos = Math.cos(el.angle)
  const sin = Math.sin(el.angle)
  return corners.map(([x, y]) => {
    const dx = x - cx
    const dy = y - cy
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]
  })
}

type ArrowheadKind = "triangle" | "dot" | "arrow" | "bar" | "crown"

function arrowheadKind(value: string | null | undefined): ArrowheadKind | null {
  if (!value) return null
  if (
    value === "triangle" ||
    value === "dot" ||
    value === "arrow" ||
    value === "bar" ||
    value === "crown"
  )
    return value
  return "triangle"
}

function markerDef(id: string, kind: ArrowheadKind, color: string): string {
  const common = `markerUnits="strokeWidth" markerWidth="3" markerHeight="2.4" refX="8" refY="1.2" orient="auto-start-reverse"`
  const c = escapeXml(color)
  switch (kind) {
    case "dot":
      return `<marker id="${id}" ${common} refX="1.2"><circle cx="1.2" cy="1.2" r="1.2" fill="${c}"/></marker>`
    case "arrow":
    case "crown":
      return `<marker id="${id}" ${common}><path d="M0,0 L10,1.2 L0,2.4" fill="none" stroke="${c}" stroke-width="0.8"/></marker>`
    case "bar":
      return `<marker id="${id}" ${common} refX="1.2"><path d="M0.6,0 L0.6,2.4" stroke="${c}" stroke-width="0.8"/></marker>`
    default:
      return `<marker id="${id}" ${common}><path d="M0,0 L10,1.2 L0,2.4 z" fill="${c}"/></marker>`
  }
}

function textElement(el: ExcalidrawElement): string {
  const fontSize = el.fontSize ?? 20
  const lineHeight = el.lineHeight ?? 1.25
  const align = el.textAlign ?? "left"
  const anchor =
    align === "center" ? "middle" : align === "right" ? "end" : "start"
  const x =
    align === "center"
      ? el.x + el.width / 2
      : align === "right"
        ? el.x + el.width
        : el.x
  const lines = (el.text ?? "").split("\n")
  const tspans = lines
    .map((line, i) => {
      const y = el.y + fontSize * (0.85 + i * lineHeight)
      return `<tspan x="${num(x)}" y="${num(y)}">${escapeXml(line)}</tspan>`
    })
    .join("")
  const color = strokeOf(el) ?? "#1e1e1e"
  return `<text${rotateTransform(el)} fill="${escapeXml(color)}" font-family="${escapeXml(fontStack(el.fontFamily))}" font-size="${fontSize}" text-anchor="${anchor}" opacity="${(el.opacity ?? 100) / 100}">${tspans}</text>`
}

function pointsPath(el: ExcalidrawElement): string {
  const points = el.points ?? []
  if (points.length === 0) return ""
  const d = points
    .map(
      ([px, py], i) =>
        `${i === 0 ? "M" : "L"}${num(el.x + px)},${num(el.y + py)}`,
    )
    .join(" ")
  return el.polygon ? `${d} Z` : d
}

function imageElement(
  el: ExcalidrawElement,
  resolveImage: ImageResolver,
): string {
  const resolved = el.fileId ? resolveImage(el.fileId) : null
  if (!resolved) {
    return `<g${rotateTransform(el)}><rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" fill="none" stroke="#868e96" stroke-dasharray="6 4"/><text x="${num(el.x + el.width / 2)}" y="${num(el.y + el.height / 2)}" text-anchor="middle" font-size="16" fill="#868e96">Image unavailable</text></g>`
  }
  const opacity =
    el.opacity === undefined ? "" : ` opacity="${el.opacity / 100}"`
  const crop = el.crop
  const naturalWidth = resolved.width ?? el.width
  const naturalHeight = resolved.height ?? el.height
  if (crop && naturalWidth > 0 && naturalHeight > 0) {
    const vx = crop.x * naturalWidth
    const vy = crop.y * naturalHeight
    const vw = crop.width * naturalWidth
    const vh = crop.height * naturalHeight
    return `<svg${rotateTransform(el)} x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" viewBox="${num(vx)} ${num(vy)} ${num(vw)} ${num(vh)}" preserveAspectRatio="none"${opacity}><image href="${escapeXml(resolved.href)}" width="${naturalWidth}" height="${naturalHeight}"/></svg>`
  }
  return `<image${rotateTransform(el)} href="${escapeXml(resolved.href)}" x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" preserveAspectRatio="none"${opacity}/>`
}

function elementSvg(
  el: ExcalidrawElement,
  resolveImage: ImageResolver,
  hatchId: (color: string) => string,
  markerId: (kind: ArrowheadKind, color: string) => string,
): string {
  switch (el.type) {
    case "rectangle": {
      const rx = el.roundness
        ? Math.min(12, Math.min(el.width, el.height) / 4)
        : 0
      return `<rect${rotateTransform(el)} x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" rx="${num(rx)}"${commonAttrs(el, hatchId)}/>`
    }
    case "ellipse":
      return `<ellipse${rotateTransform(el)} cx="${num(el.x + el.width / 2)}" cy="${num(el.y + el.height / 2)}" rx="${num(el.width / 2)}" ry="${num(el.height / 2)}"${commonAttrs(el, hatchId)}/>`
    case "diamond": {
      const cx = el.x + el.width / 2
      const cy = el.y + el.height / 2
      const points = `${num(cx)},${num(el.y)} ${num(el.x + el.width)},${num(cy)} ${num(cx)},${num(el.y + el.height)} ${num(el.x)},${num(cy)}`
      return `<polygon${rotateTransform(el)} points="${points}"${commonAttrs(el, hatchId)}/>`
    }
    case "text":
      return textElement(el)
    case "image":
      return imageElement(el, resolveImage)
    case "line":
    case "arrow":
    case "freedraw": {
      const stroke = strokeOf(el) ?? "#1e1e1e"
      const startKind = arrowheadKind(el.startArrowhead)
      const endKind = arrowheadKind(el.endArrowhead)
      const isFreedraw = el.type === "freedraw"
      const extra: Record<string, string | null> = {
        fill: isFreedraw
          ? (fillOf(el, hatchId) ?? "none")
          : el.polygon
            ? fillOf(el, hatchId)
            : "none",
        "marker-start": startKind
          ? `url(#${markerId(startKind, stroke)})`
          : null,
        "marker-mid": null,
        "marker-end": endKind ? `url(#${markerId(endKind, stroke)})` : null,
      }
      return `<path${rotateTransform(el)} d="${pointsPath(el)}"${commonAttrs(el, hatchId, extra)}/>`
    }
    default:
      return ""
  }
}

export function sceneToSvg(
  scene: ExcalidrawScene,
  resolveImage: ImageResolver = () => null,
): string {
  const elements = (scene.elements ?? [])
    .filter((el) => !el.isDeleted)
    .sort((a, b) => (a.index ?? "").localeCompare(b.index ?? ""))

  const hatchIds = new Map<string, string>()
  const hatchId = (color: string) => {
    let id = hatchIds.get(color)
    if (!id) {
      id = `hatch-${hatchIds.size}`
      hatchIds.set(color, id)
    }
    return id
  }
  const markerIds = new Map<string, string>()
  const markerDefs: string[] = []
  const markerId = (kind: ArrowheadKind, color: string) => {
    const key = `${kind}|${color}`
    let id = markerIds.get(key)
    if (!id) {
      id = `arrow-${markerIds.size}`
      markerIds.set(key, id)
      markerDefs.push(markerDef(id, kind, color))
    }
    return id
  }

  const bodies = elements.map((el) =>
    elementSvg(el, resolveImage, hatchId, markerId),
  )

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const el of elements) {
    for (const [x, y] of rotatedCorners(el)) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0
    minY = 0
    maxX = 100
    maxY = 100
  }
  const padding = 24
  minX -= padding
  minY -= padding
  maxX += padding
  maxY += padding
  const width = Math.max(1, maxX - minX)
  const height = Math.max(1, maxY - minY)

  const hatchDefs = [...hatchIds.entries()]
    .map(
      ([color, id]) =>
        `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="${escapeXml(color)}" opacity="0.25"/><line x1="0" y1="0" x2="0" y2="8" stroke="${escapeXml(color)}" stroke-width="1.5"/></pattern>`,
    )
    .join("")

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(minX)} ${num(minY)} ${num(width)} ${num(height)}" width="${num(width)}" height="${num(height)}">`,
    `<defs>${hatchDefs}${markerDefs.join("")}</defs>`,
    `<rect x="${num(minX)}" y="${num(minY)}" width="${num(width)}" height="${num(height)}" fill="#ffffff"/>`,
    ...bodies,
    `</svg>`,
    "",
  ].join("\n")
}
