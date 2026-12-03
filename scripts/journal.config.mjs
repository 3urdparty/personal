import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

const iCloudVault = join(homedir(), "Library/Mobile Documents/iCloud~md~obsidian/Documents/Vault")
const repoVault = resolve(import.meta.dir, "../content")
const vault = resolve(process.env.OBSIDIAN_VAULT_DIR || (
  existsSync(join(iCloudVault, "Logs")) ? iCloudVault : repoVault
))
const logs = join(vault, "Logs")

export const journalConfig = {
  directory: logs,
  sources: [join(logs, "Routine.md")],
  projectsDirectory: join(vault, "Projects"),
  inactiveProjectStatuses: ["archived", "complete", "inactive", "paused"],
  timeZone: process.env.OBSIDIAN_LOG_TIME_ZONE,
}
