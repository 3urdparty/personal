import type { APIRoute } from "astro"
import { getBJJGame, gameDocuments } from "@/data/bjj-game"
import { posePreview } from "@/lib/movement/pose-preview"
import { previewId } from "@/lib/movement/preview-id"
import type { PoseReference } from "@/lib/movement/game-plan"
import type { MovementDocument } from "@/lib/movement/types"

export async function getStaticPaths() {
  const { plan } = await getBJJGame()
  const refs = [
    ...plan.positions.map((p) => p.preview),
    ...plan.transitions.flatMap((e) => [e.start, e.end]),
  ]
  return [...new Map(refs.map((ref) => [previewId(ref), ref])).entries()].map(
    ([id, reference]) => ({
      params: { id },
      props: { document: gameDocuments[reference.document], reference },
    }),
  )
}
export const GET: APIRoute = ({ props }) =>
  new Response(
    posePreview(
      props.document as MovementDocument,
      props.reference as PoseReference,
    ),
    { headers: { "Content-Type": "image/svg+xml; charset=utf-8" } },
  )
