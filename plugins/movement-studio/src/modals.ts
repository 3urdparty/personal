import { Modal, Setting, SuggestModal, TFile, type App } from "obsidian"
import type {
  ActorID,
  MovementDocument,
} from "../../../src/lib/movement/types.ts"

export interface CreateMovementInput {
  title: string
  id: string
  kind: MovementDocument["kind"]
  actors: ActorID[]
  folder: string
}

const slugify = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

export class CreateMovementModal extends Modal {
  private title = ""
  private id = ""
  private kind: MovementDocument["kind"] = "exercise"
  private actorCount = "1"
  private folder: string

  constructor(
    app: App,
    defaultFolder: string,
    private submit: (input: CreateMovementInput) => Promise<void>,
  ) {
    super(app)
    this.folder = defaultFolder
  }

  onOpen() {
    this.titleEl.setText("Create movement")
    new Setting(this.contentEl).setName("Title").addText((input) =>
      input.onChange((value) => {
        this.title = value
        this.id = slugify(value)
      }),
    )
    new Setting(this.contentEl).setName("Kind").addDropdown((input) =>
      input
        .addOption("exercise", "Exercise")
        .addOption("technique", "Technique")
        .addOption("position", "Position")
        .onChange((value) => {
          this.kind = value as MovementDocument["kind"]
        }),
    )
    new Setting(this.contentEl).setName("People").addDropdown((input) =>
      input
        .addOption("1", "One person")
        .addOption("2", "Two people")
        .onChange((value) => {
          this.actorCount = value
        }),
    )
    new Setting(this.contentEl).setName("Folder").addText((input) =>
      input.setValue(this.folder).onChange((value) => {
        this.folder = value
      }),
    )
    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          if (!this.title.trim() || !this.id) return
          await this.submit({
            title: this.title.trim(),
            id: this.id,
            kind: this.kind,
            actors: this.actorCount === "2" ? ["red", "blue"] : ["red"],
            folder: this.folder,
          })
          this.close()
        }),
    )
  }

  onClose() {
    this.contentEl.empty()
  }
}

export class MovementPickerModal extends SuggestModal<TFile> {
  constructor(
    app: App,
    private choose: (file: TFile) => void,
  ) {
    super(app)
    this.setPlaceholder("Choose a movement")
  }

  getSuggestions(query: string) {
    const normalized = query.toLowerCase()
    return this.app.vault
      .getFiles()
      .filter(
        (file) =>
          file.extension === "movement" &&
          (file.basename.toLowerCase().includes(normalized) ||
            file.path.toLowerCase().includes(normalized)),
      )
  }

  renderSuggestion(file: TFile, el: HTMLElement) {
    el.createDiv({ text: file.basename })
    el.createEl("small", { text: file.path })
  }

  onChooseSuggestion(file: TFile) {
    this.choose(file)
  }
}

export class RenameMovementModal extends Modal {
  private id: string

  constructor(
    app: App,
    current: string,
    private submit: (id: string) => Promise<void>,
  ) {
    super(app)
    this.id = current
  }

  onOpen() {
    this.titleEl.setText("Rename movement")
    new Setting(this.contentEl)
      .setName("Identifier")
      .setDesc("Lowercase letters, numbers, and hyphens.")
      .addText((input) =>
        input.setValue(this.id).onChange((value) => {
          this.id = value.trim()
        }),
      )
    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText("Rename")
        .setCta()
        .onClick(async () => {
          await this.submit(this.id)
          this.close()
        }),
    )
  }

  onClose() {
    this.contentEl.empty()
  }
}
