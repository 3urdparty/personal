export interface CanvasNodeData {
  id?: string
  type?: string
  file?: string
}

export interface CanvasDocumentData {
  nodes?: CanvasNodeData[]
}

export const isMovementPath = (path: string | undefined) =>
  Boolean(path?.toLowerCase().endsWith(".movement"))

export function movementCanvasFiles(document: CanvasDocumentData) {
  return (document.nodes ?? [])
    .filter(
      (node): node is CanvasNodeData & { file: string } =>
        node.type === "file" && isMovementPath(node.file),
    )
    .map((node) => node.file)
}

export function canvasFiles(document: CanvasDocumentData) {
  return (document.nodes ?? [])
    .filter(
      (node): node is CanvasNodeData & { file: string } =>
        node.type === "file" && Boolean(node.file),
    )
    .map((node) => node.file)
}

export function matchCanvasMovementCards(
  files: readonly string[],
  labels: readonly string[],
) {
  const remaining = files.map((file, index) => ({
    file,
    index,
    basename: file.slice(file.lastIndexOf("/") + 1),
    displayName: file
      .slice(file.lastIndexOf("/") + 1)
      .replace(/\.(?:movement|md|mdx)$/i, ""),
  }))
  return labels.map((label) => {
    const text = label.trim()
    const match = remaining.findIndex(
      (file) => file.basename === text || file.displayName === text,
    )
    if (match < 0) return null
    const [found] = remaining.splice(match, 1)
    return found.file
  })
}
