import { exportToBlob } from "@excalidraw/excalidraw"
import "@excalidraw/excalidraw/index.css"

/**
 * Browser harness for official Excalidraw PNG export (#60). Bundled
 * with esbuild at export time and driven by Playwright; exposes
 * `window.__exportExcalidrawPng(payload)` returning base64 PNG bytes
 * rendered by Excalidraw's own CanvasKit exporter at 2× scale.
 */

type ExportPayload = {
  elements: unknown[]
  appState?: Record<string, unknown>
  files: Record<string, unknown>
}

declare global {
  interface Window {
    __excalidrawHarnessReady?: boolean
    __exportExcalidrawPng?: (payload: ExportPayload) => Promise<string>
  }
}

window.__exportExcalidrawPng = async (payload) => {
  await document.fonts.ready
  const blob = await exportToBlob({
    elements: payload.elements as never,
    appState: {
      ...payload.appState,
      exportBackground: true,
      viewBackgroundColor: "#ffffff",
      exportScale: 2,
    } as never,
    files: payload.files as never,
    mimeType: "image/png",
    exportPadding: 24,
  })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ""
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

window.__excalidrawHarnessReady = true
