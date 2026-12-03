import { PluginSettingTab, Setting, normalizePath } from "obsidian"
import type MovementStudioPlugin from "./main.ts"

export class MovementStudioSettingTab extends PluginSettingTab {
  constructor(private plugin: MovementStudioPlugin) {
    super(plugin.app, plugin)
  }

  display() {
    this.containerEl.empty()
    new Setting(this.containerEl)
      .setName("Default movement folder")
      .setDesc("New generic movement files are created here.")
      .addText((input) =>
        input
          .setPlaceholder("Movements")
          .setValue(this.plugin.settings.defaultFolder)
          .onChange(async (value) => {
            this.plugin.settings.defaultFolder = normalizePath(
              value || "Movements",
            )
            await this.plugin.saveSettings()
          }),
      )
    new Setting(this.containerEl)
      .setName("Inline preview height")
      .setDesc("Height of the 3D viewport embedded inside notes.")
      .addSlider((slider) =>
        slider
          .setLimits(240, 560, 20)
          .setValue(this.plugin.settings.embedHeight)
          .onChange(async (value) => {
            this.plugin.settings.embedHeight = value
            await this.plugin.saveSettings()
          }),
      )
  }
}
