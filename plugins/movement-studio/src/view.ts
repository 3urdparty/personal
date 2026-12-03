import { Notice, Platform, TextFileView, type WorkspaceLeaf } from "obsidian"
import { createEditor } from "../../../src/lib/movement/editor.ts"
import { createPlayer } from "../../../src/lib/movement/player.ts"
import {
  parseMovement,
  serializeMovement,
  validateMovement,
} from "../../../src/lib/movement/validation.ts"
import type { MovementDocument } from "../../../src/lib/movement/types.ts"
import type { MovementStudioHost } from "./host.ts"

export const MOVEMENT_VIEW_TYPE = "movement-studio-view"

const pretty = (movement: MovementDocument) =>
  `${JSON.stringify(JSON.parse(serializeMovement(movement)), null, 2)}\n`

export class MovementFileView extends TextFileView {
  private editor?: ReturnType<typeof createEditor>
  private player?: ReturnType<typeof createPlayer>
  private baseData = ""
  private invalidDraft = false

  constructor(
    leaf: WorkspaceLeaf,
    private host: MovementStudioHost,
  ) {
    super(leaf)
  }

  getViewType() {
    return MOVEMENT_VIEW_TYPE
  }

  getDisplayText() {
    return this.file?.basename ?? "Movement"
  }

  getIcon() {
    return "person-standing"
  }

  getViewData() {
    return this.data
  }

  setViewData(data: string, clear: boolean) {
    if (clear) this.clear()
    this.data = data
    this.baseData = data
    const path = this.file?.path
    const recovered = path ? this.host.getDraft(path) : undefined
    const candidate = recovered && recovered !== data ? recovered : data
    this.render(candidate, Boolean(recovered && recovered !== data))
  }

  private render(raw: string, recovered: boolean) {
    this.editor?.dispose()
    this.player?.dispose()
    this.editor = undefined
    this.player = undefined
    this.contentEl.empty()
    this.contentEl.addClass("movement-studio-view", "movement-studio-root")
    const path = this.file?.path

    let movement: MovementDocument
    try {
      movement = parseMovement(JSON.parse(raw))
    } catch (error) {
      this.invalidDraft = recovered
      this.renderRawRecovery(raw, error, recovered)
      return
    }

    const id = this.file?.basename ?? movement.id
    movement.id = id
    const idValidation = validateMovement(movement)
    if (!idValidation.valid) {
      this.invalidDraft = recovered
      this.renderRawRecovery(
        raw,
        new Error(
          `Rename this file to a lowercase hyphenated identifier.\n${idValidation.errors.join("\n")}`,
        ),
        recovered,
      )
      return
    }

    this.invalidDraft = false
    if (recovered) this.renderRecoveryBanner(movement)
    const root = this.contentEl.createDiv({
      cls: "movement-studio-editor-host",
    })
    if (Platform.isMobileApp) {
      root.createEl("h2", { text: movement.title })
      root.createEl("p", {
        text: "Movement editing is available in the desktop app.",
        cls: "movement-studio-mobile-note",
      })
      const player = root.createDiv()
      this.player = createPlayer(player)
      this.player.load(movement)
      return
    }

    this.editor = createEditor(root, movement, {
      draftStore: false,
      fileActions: false,
      lockedId: id,
      draftMessage: "Autosaves to this movement file",
      onChange: (document, validation) => {
        if (!path) return
        this.host.rememberDraft(path, document)
        this.invalidDraft = !validation.valid
        if (!validation.valid) return
        this.data = pretty(document)
        this.requestSave()
      },
    })
  }

  private renderRecoveryBanner(movement: MovementDocument) {
    const banner = this.contentEl.createDiv({
      cls: "movement-studio-recovery-banner",
    })
    banner.createSpan({ text: "Recovered unsaved movement changes." })
    const save = banner.createEl("button", {
      text: "Save recovered changes",
      cls: "mod-cta",
      attr: { type: "button" },
    })
    save.addEventListener("click", () => {
      this.data = pretty(movement)
      this.invalidDraft = false
      this.requestSave()
      this.render(this.data, false)
    })
    const discard = banner.createEl("button", {
      text: "Discard recovery",
      attr: { type: "button" },
    })
    discard.addEventListener("click", async () => {
      const path = this.file?.path
      if (path) await this.host.clearDraft(path)
      this.setViewData(this.baseData, true)
    })
  }

  private renderRawRecovery(raw: string, error: unknown, recovered: boolean) {
    const panel = this.contentEl.createDiv({
      cls: "movement-studio-raw-recovery",
    })
    panel.createEl("h3", {
      text: recovered
        ? "Recovered movement needs attention"
        : "Invalid movement file",
    })
    panel.createEl("pre", {
      text: error instanceof Error ? error.message : String(error),
    })
    const source = panel.createEl("textarea", {
      attr: {
        "aria-label": "Movement JSON",
        spellcheck: "false",
      },
    })
    source.value = raw
    const actions = panel.createDiv({ cls: "movement-studio-raw-actions" })
    const apply = actions.createEl("button", {
      text: "Apply valid JSON",
      cls: "mod-cta",
      attr: { type: "button" },
    })
    apply.addEventListener("click", () => {
      try {
        const movement = parseMovement(JSON.parse(source.value))
        movement.id = this.file?.basename ?? movement.id
        const validation = validateMovement(movement)
        if (!validation.valid) throw new Error(validation.errors.join("\n"))
        this.data = pretty(movement)
        this.invalidDraft = false
        this.requestSave()
        this.render(this.data, false)
      } catch (applyError) {
        new Notice(
          applyError instanceof Error ? applyError.message : String(applyError),
          8_000,
        )
      }
    })
    if (recovered) {
      const discard = actions.createEl("button", {
        text: "Discard recovery",
        attr: { type: "button" },
      })
      discard.addEventListener("click", async () => {
        const path = this.file?.path
        if (path) await this.host.clearDraft(path)
        this.setViewData(this.baseData, true)
      })
    }
  }

  currentDocument() {
    if (this.editor) return this.editor.document
    return parseMovement(JSON.parse(this.data))
  }

  async renameTo(id: string) {
    const file = this.file
    if (!file) return
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))
      throw new Error("Use a lowercase hyphenated identifier.")
    const parent = file.parent?.path
    const path =
      parent && parent !== "/" ? `${parent}/${id}.movement` : `${id}.movement`
    const existing = this.app.vault.getAbstractFileByPath(path)
    if (existing && existing !== file)
      throw new Error(`A file already exists at ${path}.`)
    const oldPath = file.path
    const movement = this.currentDocument()
    movement.id = id
    await this.app.fileManager.renameFile(file, path)
    this.data = pretty(movement)
    await this.app.vault.process(file, () => this.data)
    await this.host.clearDraft(oldPath)
    await this.host.clearDraft(path)
    this.setViewData(this.data, true)
  }

  override async save(clear = false) {
    await super.save(clear)
    const path = this.file?.path
    if (path && !this.invalidDraft) await this.host.clearDraft(path)
  }

  clear() {
    this.editor?.dispose()
    this.player?.dispose()
    this.editor = undefined
    this.player = undefined
    this.contentEl.empty()
  }
}
