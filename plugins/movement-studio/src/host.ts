import type { App, TFile } from "obsidian"
import type { MovementDocument } from "../../../src/lib/movement/types.ts"

export interface MovementStudioSettings {
  defaultFolder: string
  embedHeight: number
}

export interface MovementStudioHost {
  app: App
  settings: MovementStudioSettings
  resolveMovement(link: string, sourcePath: string): TFile | null
  readMovement(file: TFile): Promise<MovementDocument>
  openMovement(file: TFile): Promise<void>
  getDraft(path: string): string | undefined
  rememberDraft(path: string, movement: MovementDocument): void
  clearDraft(path: string): Promise<void>
}
