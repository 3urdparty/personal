import type { APIRoute } from "astro"
import { movements } from "@/data/movements"
import { serializeMovement } from "@/lib/movement/validation"
export function getStaticPaths() {
  return movements.map((movement) => ({
    params: { id: movement.id },
    props: { movement },
  }))
}
export const GET: APIRoute = ({ props }) =>
  new Response(serializeMovement(props.movement), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  })
