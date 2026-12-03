import {
  MarkdownRenderChild,
  Modal,
  TFile,
  type MarkdownPostProcessor,
} from "obsidian"
import { createPlayer } from "../../../src/lib/movement/player.ts"
import type { MovementDocument } from "../../../src/lib/movement/types.ts"
import type { MovementStudioHost } from "./host.ts"

export class MovementPlayerModal extends Modal {
  private player?: ReturnType<typeof createPlayer>

  constructor(
    app: MovementStudioHost["app"],
    private movement: MovementDocument,
  ) {
    super(app)
  }

  onOpen() {
    this.modalEl.addClass("movement-studio-player-modal")
    this.titleEl.setText(this.movement.title)
    const host = this.contentEl.createDiv({ cls: "movement-studio-root" })
    this.player = createPlayer(host)
    this.player.load(this.movement)
  }

  onClose() {
    this.player?.dispose()
    this.player = undefined
    this.contentEl.empty()
  }
}

export class MovementEmbedController {
  private player?: ReturnType<typeof createPlayer>
  private observer?: IntersectionObserver
  private disposed = false
  private renderToken = 0
  private movement?: MovementDocument
  private file?: TFile
  private refreshButton?: HTMLButtonElement
  private body: HTMLElement
  private title: HTMLElement
  private modifyRef

  constructor(
    private host: MovementStudioHost,
    private container: HTMLElement,
    private target: string,
    private sourcePath: string,
  ) {
    container.replaceChildren()
    container.addClass("movement-studio-embed", "movement-studio-root")
    container.style.setProperty(
      "--movement-embed-height",
      `${host.settings.embedHeight}px`,
    )
    const header = container.createDiv({ cls: "movement-studio-embed-header" })
    this.title = header.createDiv({
      cls: "movement-studio-embed-title",
      text: "Movement",
    })
    const actions = header.createDiv({ cls: "movement-studio-embed-actions" })
    const expand = actions.createEl("button", {
      text: "Expand",
      attr: { type: "button" },
    })
    const edit = actions.createEl("button", {
      text: "Open",
      attr: { type: "button" },
    })
    this.refreshButton = actions.createEl("button", {
      text: "Retry",
      cls: "movement-studio-retry",
      attr: { type: "button", hidden: "" },
    })
    this.body = container.createDiv({ cls: "movement-studio-embed-body" })
    this.body.setText("Movement preview will load when visible.")

    expand.addEventListener("click", () => {
      if (this.movement)
        new MovementPlayerModal(this.host.app, this.movement).open()
    })
    edit.addEventListener("click", () => {
      if (this.file) void this.host.openMovement(this.file)
    })
    this.refreshButton.addEventListener("click", () => void this.refresh())

    this.modifyRef = this.host.app.vault.on("modify", (file) => {
      if (file instanceof TFile && file.path === this.file?.path)
        void this.refresh()
    })

    if (typeof IntersectionObserver === "undefined") void this.refresh()
    else {
      this.observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            this.observer?.disconnect()
            this.observer = undefined
            void this.refresh()
          }
        },
        { rootMargin: "240px" },
      )
      this.observer.observe(container)
    }
  }

  async refresh() {
    const token = ++this.renderToken
    this.player?.dispose()
    this.player = undefined
    this.body.replaceChildren()
    this.body.createDiv({ text: "Loading movement…" })
    this.refreshButton?.setAttr("hidden", "")
    try {
      const file = this.host.resolveMovement(this.target, this.sourcePath)
      if (!file) throw new Error(`Movement not found: ${this.target}`)
      const movement = await this.host.readMovement(file)
      if (this.disposed || token !== this.renderToken) return
      this.file = file
      this.movement = movement
      this.title.setText(movement.title)
      this.body.replaceChildren()
      this.player = createPlayer(this.body)
      this.player.load(movement)
    } catch (error) {
      if (this.disposed || token !== this.renderToken) return
      this.body.replaceChildren()
      this.body.createDiv({
        cls: "movement-studio-inline-error",
        text: error instanceof Error ? error.message : String(error),
      })
      this.refreshButton?.removeAttribute("hidden")
    }
  }

  dispose() {
    this.disposed = true
    this.renderToken++
    this.observer?.disconnect()
    this.host.app.vault.offref(this.modifyRef)
    this.player?.dispose()
    this.container.replaceChildren()
  }
}

class MovementEmbedChild extends MarkdownRenderChild {
  private controller?: MovementEmbedController

  constructor(
    container: HTMLElement,
    private host: MovementStudioHost,
    private target: string,
    private sourcePath: string,
  ) {
    super(container)
  }

  onload() {
    this.controller = new MovementEmbedController(
      this.host,
      this.containerEl,
      this.target,
      this.sourcePath,
    )
  }

  onunload() {
    this.controller?.dispose()
    this.controller = undefined
  }
}

const movementTarget = (value: string | null) => {
  if (!value) return null
  let target = value.split("#", 1)[0].split("|", 1)[0].trim()
  try {
    target = decodeURIComponent(target)
  } catch {}
  return target.toLowerCase().endsWith(".movement") ? target : null
}

export function createReadingProcessor(
  host: MovementStudioHost,
): MarkdownPostProcessor {
  return (el, context) => {
    const embeds = Array.from(
      el.querySelectorAll<HTMLElement>(".internal-embed[src]"),
    )
    for (const embed of embeds) {
      const target = movementTarget(embed.getAttribute("src"))
      if (!target || embed.dataset.movementStudio === "mounted") continue
      const container = document.createElement("div")
      container.dataset.movementStudio = "mounted"
      embed.replaceWith(container)
      context.addChild(
        new MovementEmbedChild(container, host, target, context.sourcePath),
      )
    }
  }
}
