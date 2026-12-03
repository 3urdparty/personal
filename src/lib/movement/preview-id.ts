import type { PoseReference } from "./game-plan"
export const previewId = (ref: PoseReference) =>
  `${ref.document.replaceAll("/", "-")}-t${String(ref.time).replaceAll(".", "_")}-${ref.view ?? "perspective"}-${ref.actor ?? "red"}`
