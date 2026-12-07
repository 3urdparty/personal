let renderId = 0
let pending = Promise.resolve()
let themeListenerBound = false

// Diagrams seen in the current document, with their original source
// text captured before first render (re-rendering on theme change
// needs the source, not the rendered SVG). Nodes are pruned once
// disconnected (e.g. after a ClientRouter swap, #12).
const liveDiagrams = new Map<HTMLElement, string>()

async function renderDiagrams(rerenderAll: boolean) {
  const targets = [...liveDiagrams.entries()].filter(
    ([node]) => node.isConnected && (rerenderAll || !node.dataset.rendered),
  )
  if (targets.length === 0) return

  const mermaidUrl =
    "https://cdn.jsdelivr.net/npm/mermaid@12.1.0/dist/mermaid.esm.min.mjs"
  const { default: mermaid } = await import(/* @vite-ignore */ mermaidUrl)
  await document.fonts.ready
  const dark =
    document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme &&
      matchMedia("(prefers-color-scheme: dark)").matches)

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: dark ? "dark" : "neutral",
    fontFamily: "IBM Plex Sans, sans-serif",
    flowchart: { htmlLabels: false, curve: "linear" },
  })

  for (const [node, source] of targets) {
    if (!node.isConnected) continue
    try {
      const { svg } = await mermaid.render(
        `mermaid-diagram-${renderId++}`,
        source,
      )
      node.innerHTML = svg
      node.dataset.rendered = "true"
    } catch (error) {
      console.error("Could not render Mermaid diagram", error)
    }
  }
}

function queueRender(rerenderAll: boolean) {
  pending = pending
    .then(() => renderDiagrams(rerenderAll))
    .catch((error) => console.error("Could not load Mermaid", error))
}

/**
 * Render any not-yet-rendered `pre.mermaid` diagrams in the current
 * document (#12: safe to call again after ClientRouter swaps, since it
 * re-queries the DOM and skips already-rendered diagrams).
 */
export function mountMermaidDiagrams() {
  for (const node of liveDiagrams.keys()) {
    if (!node.isConnected) liveDiagrams.delete(node)
  }
  for (const node of document.querySelectorAll<HTMLElement>("pre.mermaid")) {
    if (!liveDiagrams.has(node) && !node.dataset.rendered) {
      liveDiagrams.set(node, node.textContent ?? "")
    }
  }
  if (liveDiagrams.size === 0) return

  queueRender(false)
  if (!themeListenerBound) {
    themeListenerBound = true
    document.addEventListener("theme-change", () => queueRender(true))
  }
}
