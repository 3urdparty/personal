import { TFile } from "obsidian"
import { posePreview } from "../../../src/lib/movement/pose-preview.ts"
import type { PoseReference } from "../../../src/lib/movement/game-plan.ts"
import {
  canvasFiles,
  matchCanvasMovementCards,
  movementCanvasFiles,
  type CanvasDocumentData,
} from "./canvas-model.ts"
import { MovementEmbedController } from "./embed.ts"
import type { MovementStudioHost } from "./host.ts"

interface CanvasViewLike {
  file?: TFile
  containerEl: HTMLElement
}

interface MountedCanvasPreview {
  content: HTMLElement
  controller: { dispose(): void }
  gameplan: boolean
  originalClassName: string
  originalChildren: Node[]
  target: string
}

interface GameplanFrontmatter {
  title?: string
  bjjPreview?: { start?: PoseReference }
}

class GameplanCanvasThumbnail {
  private disposed = false
  private renderToken = 0
  private movementPath?: string
  private modifyRef
  private abort = new AbortController()

  constructor(
    private host: MovementStudioHost,
    private container: HTMLElement,
    private notePath: string,
  ) {
    container.replaceChildren()
    container.addClass("movement-studio-gameplan-thumbnail")
    container.addEventListener(
      "dblclick",
      () => {
        const note = host.app.vault.getAbstractFileByPath(notePath)
        if (note instanceof TFile) {
          const leaf = host.app.workspace.getLeaf("tab")
          void leaf
            .openFile(note)
            .then(() => host.app.workspace.revealLeaf(leaf))
        }
      },
      { signal: this.abort.signal },
    )
    this.modifyRef = host.app.vault.on("modify", (file) => {
      if (
        file instanceof TFile &&
        (file.path === notePath || file.path === this.movementPath)
      )
        void this.refresh()
    })
    void this.refresh()
  }

  private async refresh() {
    const token = ++this.renderToken
    try {
      const note = this.host.app.vault.getAbstractFileByPath(this.notePath)
      if (!(note instanceof TFile))
        throw new Error(`Game-plan note not found: ${this.notePath}`)
      const frontmatter = this.host.app.metadataCache.getFileCache(note)
        ?.frontmatter as GameplanFrontmatter | undefined
      const reference = frontmatter?.bjjPreview?.start
      if (!reference)
        throw new Error("This game-plan note has no preview pose.")
      const subjectRoot = note.path.replace(
        /\/(?:positions|transitions)\/[^/]+$/,
        "",
      )
      const movementPath = `${subjectRoot}/${reference.document}.movement`
      const movementFile = this.host.resolveMovement(movementPath, note.path)
      if (!movementFile) throw new Error(`Movement not found: ${movementPath}`)
      const movement = await this.host.readMovement(movementFile)
      if (this.disposed || token !== this.renderToken) return
      this.movementPath = movementFile.path
      const title = frontmatter?.title ?? note.basename
      this.container.replaceChildren()
      this.container.setAttribute("title", title)
      this.container.setAttribute("aria-label", title)
      this.container.dataset.tooltipPosition = "top"
      const image = this.container.createDiv({
        cls: "movement-studio-gameplan-image",
      })
      image.innerHTML = posePreview(movement, reference)
    } catch (error) {
      if (this.disposed || token !== this.renderToken) return
      this.container.replaceChildren()
      this.container.addClass("movement-studio-gameplan-error")
      this.container.setAttribute(
        "title",
        error instanceof Error ? error.message : String(error),
      )
      this.container.createSpan({ text: "?" })
    }
  }

  dispose() {
    this.disposed = true
    this.renderToken++
    this.abort.abort()
    this.host.app.vault.offref(this.modifyRef)
    this.container.replaceChildren()
  }
}

const canvasLabel = (node: HTMLElement) =>
  node.querySelector<HTMLElement>(".canvas-node-label")?.textContent?.trim() ??
  node.querySelector<HTMLElement>(".file-embed-title")?.textContent?.trim() ??
  node.textContent?.trim() ??
  ""

export class CanvasMovementPreviews {
  private mounted = new Map<HTMLElement, MountedCanvasPreview>()
  private observer: MutationObserver
  private eventCleanup: Array<() => void> = []
  private scanTimer?: number
  private scanGeneration = 0

  constructor(private host: MovementStudioHost) {
    this.observer = new MutationObserver(() => this.scheduleScan())
    this.observer.observe(document.body, { childList: true, subtree: true })
    const layoutRef = host.app.workspace.on("layout-change", () =>
      this.scheduleScan(),
    )
    const leafRef = host.app.workspace.on("active-leaf-change", () =>
      this.scheduleScan(),
    )
    const modifyRef = host.app.vault.on("modify", (file) => {
      if (file instanceof TFile && file.extension === "canvas")
        this.scheduleScan()
    })
    const renameRef = host.app.vault.on("rename", () => this.scheduleScan())
    this.eventCleanup.push(
      () => host.app.workspace.offref(layoutRef),
      () => host.app.workspace.offref(leafRef),
      () => host.app.vault.offref(modifyRef),
      () => host.app.vault.offref(renameRef),
    )
    this.scheduleScan()
  }

  private scheduleScan() {
    if (this.scanTimer !== undefined) window.clearTimeout(this.scanTimer)
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = undefined
      void this.scan()
    }, 80)
  }

  private async scan() {
    const generation = ++this.scanGeneration
    this.cleanupDetached()
    const leaves = this.host.app.workspace.getLeavesOfType("canvas")
    for (const leaf of leaves) {
      const view = leaf.view as unknown as CanvasViewLike
      if (!view.file || !view.containerEl) continue
      let canvas: CanvasDocumentData
      try {
        canvas = JSON.parse(await this.host.app.vault.cachedRead(view.file))
      } catch {
        continue
      }
      if (generation !== this.scanGeneration) return
      const gameplan =
        view.file.basename.toLowerCase() === "gameplan" ||
        view.file.name.toLowerCase().endsWith(".gameplan.canvas")
      const files = gameplan ? canvasFiles(canvas) : movementCanvasFiles(canvas)
      const nodes = Array.from(
        view.containerEl.querySelectorAll<HTMLElement>(".canvas-node"),
      )

      const remainingCounts = new Map<string, number>()
      for (const file of files)
        remainingCounts.set(file, (remainingCounts.get(file) ?? 0) + 1)
      for (const node of nodes) {
        const preview = this.mounted.get(node)
        if (!preview) continue
        if (preview.gameplan !== gameplan) {
          this.unmount(node)
          continue
        }
        const remaining = remainingCounts.get(preview.target) ?? 0
        if (remaining > 0) remainingCounts.set(preview.target, remaining - 1)
        else this.unmount(node)
      }

      const remainingFiles = files.filter((file) => {
        const remaining = remainingCounts.get(file) ?? 0
        if (remaining <= 0) return false
        remainingCounts.set(file, remaining - 1)
        return true
      })

      const candidates = nodes.filter((node) => {
        if (this.mounted.has(node)) return false
        if (gameplan) return Boolean(node.querySelector(".canvas-node-container"))
        return Boolean(
          node.querySelector(
            ".canvas-node-content.file-embed.mod-generic, .canvas-node-content.file-embed",
          ),
        )
      })
      const assignments = matchCanvasMovementCards(
        remainingFiles,
        candidates.map(canvasLabel),
      )
      candidates.forEach((node, index) => {
        const target = assignments[index]
        if (target) this.mount(node, target, view.file!.path, gameplan)
      })
    }
  }

  private mount(
    node: HTMLElement,
    target: string,
    sourcePath: string,
    gameplan: boolean,
  ) {
    const content = node.querySelector<HTMLElement>(
      gameplan ? ".canvas-node-container" : ".canvas-node-content",
    )
    if (!content) return
    const originalClassName = content.className
    const originalChildren = Array.from(content.childNodes).map((child) =>
      child.cloneNode(true),
    )
    const container = document.createElement("div")
    container.addClass(
      gameplan
        ? "movement-studio-gameplan-preview"
        : "movement-studio-canvas-preview",
    )
    content.replaceChildren(container)
    content.addClass("movement-studio-canvas-content")
    node.addClass(
      gameplan
        ? "movement-studio-gameplan-node"
        : "movement-studio-canvas-node",
    )
    node.dataset.movementStudioCanvas = target
    const controller = gameplan
      ? new GameplanCanvasThumbnail(this.host, container, target)
      : new MovementEmbedController(this.host, container, target, sourcePath)
    this.mounted.set(node, {
      content,
      controller,
      gameplan,
      originalClassName,
      originalChildren,
      target,
    })
  }

  private unmount(node: HTMLElement) {
    const preview = this.mounted.get(node)
    if (!preview) return
    preview.controller.dispose()
    preview.content.className = preview.originalClassName
    preview.content.replaceChildren(
      ...preview.originalChildren.map((child) => child.cloneNode(true)),
    )
    node.removeClass("movement-studio-canvas-node")
    node.removeClass("movement-studio-gameplan-node")
    delete node.dataset.movementStudioCanvas
    this.mounted.delete(node)
  }

  private cleanupDetached() {
    for (const node of this.mounted.keys())
      if (!document.contains(node)) this.unmount(node)
  }

  dispose() {
    this.scanGeneration++
    if (this.scanTimer !== undefined) window.clearTimeout(this.scanTimer)
    this.observer.disconnect()
    for (const cleanup of this.eventCleanup) cleanup()
    this.eventCleanup = []
    for (const node of Array.from(this.mounted.keys())) this.unmount(node)
  }
}
