import { Notice, Plugin, TFile, normalizePath, type Editor } from "obsidian"
import { createMovementDocument } from "../../../src/lib/movement/create.ts"
import {
  parseMovement,
  serializeMovement,
  validateMovement,
} from "../../../src/lib/movement/validation.ts"
import type { MovementDocument } from "../../../src/lib/movement/types.ts"
import { createReadingProcessor, MovementPlayerModal } from "./embed.ts"
import { CanvasMovementPreviews } from "./canvas.ts"
import type { MovementStudioHost, MovementStudioSettings } from "./host.ts"
import { createLivePreviewExtension } from "./live-preview.ts"
import {
  CreateMovementModal,
  MovementPickerModal,
  RenameMovementModal,
  type CreateMovementInput,
} from "./modals.ts"
import { MovementStudioSettingTab } from "./settings.ts"
import { MOVEMENT_VIEW_TYPE, MovementFileView } from "./view.ts"

interface StoredData {
  settings?: Partial<MovementStudioSettings>
  drafts?: Record<string, string>
}

const defaultSettings: MovementStudioSettings = {
  defaultFolder: "Movements",
  embedHeight: 340,
}

const pretty = (movement: MovementDocument) =>
  `${JSON.stringify(JSON.parse(serializeMovement(movement)), null, 2)}\n`

export default class MovementStudioPlugin
  extends Plugin
  implements MovementStudioHost
{
  settings = { ...defaultSettings }
  private drafts: Record<string, string> = {}
  private draftSaveTimer?: number

  async onload() {
    await this.loadState()
    this.registerView(
      MOVEMENT_VIEW_TYPE,
      (leaf) => new MovementFileView(leaf, this),
    )
    this.registerExtensions(["movement"], MOVEMENT_VIEW_TYPE)
    this.registerMarkdownPostProcessor(createReadingProcessor(this), 100)
    this.registerEditorExtension(createLivePreviewExtension(this))
    const canvasPreviews = new CanvasMovementPreviews(this)
    this.register(() => canvasPreviews.dispose())
    this.addSettingTab(new MovementStudioSettingTab(this))
    this.addRibbonIcon("person-standing", "Create movement", () =>
      this.openCreateModal(),
    )

    this.addCommand({
      id: "create-movement",
      name: "Create movement",
      callback: () => this.openCreateModal(),
    })
    this.addCommand({
      id: "insert-movement-embed",
      name: "Insert movement embed",
      editorCallback: (editor: Editor) => {
        new MovementPickerModal(this.app, (file) => {
          editor.replaceSelection(`![[${file.path}]]`)
        }).open()
      },
    })
    this.addCommand({
      id: "validate-movement",
      name: "Validate active movement",
      checkCallback: (checking) => {
        const view = this.activeMovementView()
        if (!view) return false
        if (!checking) {
          const result = validateMovement(view.currentDocument())
          new Notice(
            result.valid ? "Movement is valid." : result.errors.join("\n"),
            result.valid ? 3_000 : 8_000,
          )
        }
        return true
      },
    })
    this.addCommand({
      id: "open-movement-player",
      name: "Open active movement in player",
      checkCallback: (checking) => {
        const view = this.activeMovementView()
        if (!view) return false
        if (!checking)
          new MovementPlayerModal(this.app, view.currentDocument()).open()
        return true
      },
    })
    this.addCommand({
      id: "rename-movement",
      name: "Rename active movement",
      checkCallback: (checking) => {
        const view = this.activeMovementView()
        if (!view?.file) return false
        if (!checking)
          new RenameMovementModal(this.app, view.file.basename, async (id) => {
            try {
              await view.renameTo(id)
            } catch (error) {
              new Notice(
                error instanceof Error ? error.message : String(error),
                8_000,
              )
              throw error
            }
          }).open()
        return true
      },
    })

    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(
        this.app.vault.on("rename", (file, oldPath) => {
          if (!(file instanceof TFile) || file.extension !== "movement") return
          const draft = this.drafts[oldPath]
          if (!draft) return
          delete this.drafts[oldPath]
          this.drafts[file.path] = draft
          this.scheduleStateSave()
        }),
      )
    })
  }

  async onunload() {
    if (this.draftSaveTimer !== undefined)
      window.clearTimeout(this.draftSaveTimer)
    await this.saveState()
  }

  private activeMovementView() {
    return this.app.workspace.getActiveViewOfType(MovementFileView)
  }

  resolveMovement(link: string, sourcePath: string) {
    let target = link.split("#", 1)[0].split("|", 1)[0]
    try {
      target = decodeURIComponent(target)
    } catch {}
    const cached = this.app.metadataCache.getFirstLinkpathDest(
      target,
      sourcePath,
    )
    if (cached instanceof TFile && cached.extension === "movement")
      return cached
    const direct = this.app.vault.getAbstractFileByPath(
      normalizePath(target.replace(/^\//, "")),
    )
    if (direct instanceof TFile && direct.extension === "movement")
      return direct
    const parent = sourcePath.includes("/")
      ? sourcePath.slice(0, sourcePath.lastIndexOf("/"))
      : ""
    const relative = this.app.vault.getAbstractFileByPath(
      normalizePath(parent ? `${parent}/${target}` : target),
    )
    return relative instanceof TFile && relative.extension === "movement"
      ? relative
      : null
  }

  async readMovement(file: TFile) {
    return parseMovement(JSON.parse(await this.app.vault.cachedRead(file)))
  }

  async openMovement(file: TFile) {
    const leaf = this.app.workspace.getLeaf("tab")
    await leaf.openFile(file)
    await this.app.workspace.revealLeaf(leaf)
  }

  getDraft(path: string) {
    return this.drafts[path]
  }

  rememberDraft(path: string, movement: MovementDocument) {
    this.drafts[path] = pretty(movement)
    this.scheduleStateSave()
  }

  async clearDraft(path: string) {
    if (!(path in this.drafts)) return
    delete this.drafts[path]
    await this.saveState()
  }

  async saveSettings() {
    await this.saveState()
  }

  private async loadState() {
    const stored = (await this.loadData()) as StoredData | null
    this.settings = { ...defaultSettings, ...stored?.settings }
    this.drafts = stored?.drafts ?? {}
  }

  private scheduleStateSave() {
    if (this.draftSaveTimer !== undefined)
      window.clearTimeout(this.draftSaveTimer)
    this.draftSaveTimer = window.setTimeout(() => {
      this.draftSaveTimer = undefined
      void this.saveState()
    }, 500)
  }

  private async saveState() {
    await this.saveData({ settings: this.settings, drafts: this.drafts })
  }

  private openCreateModal() {
    new CreateMovementModal(this.app, this.settings.defaultFolder, (input) =>
      this.createMovement(input),
    ).open()
  }

  private async createMovement(input: CreateMovementInput) {
    try {
      const folder = normalizePath(input.folder || this.settings.defaultFolder)
      await this.ensureFolder(folder)
      const path = normalizePath(`${folder}/${input.id}.movement`)
      if (this.app.vault.getAbstractFileByPath(path))
        throw new Error(`A file already exists at ${path}.`)
      const movement = createMovementDocument(input)
      const file = await this.app.vault.create(path, pretty(movement))
      await this.openMovement(file)
    } catch (error) {
      new Notice(error instanceof Error ? error.message : String(error), 8_000)
      throw error
    }
  }

  private async ensureFolder(path: string) {
    if (!path) return
    const parts = normalizePath(path).split("/").filter(Boolean)
    let current = ""
    for (const part of parts) {
      current = current ? `${current}/${part}` : part
      if (!this.app.vault.getAbstractFileByPath(current))
        await this.app.vault.createFolder(current)
    }
  }
}
