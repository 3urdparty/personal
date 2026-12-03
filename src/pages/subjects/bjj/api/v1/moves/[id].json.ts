import { bjjMoves } from "@/data/bjj"
import type { APIRoute } from "astro"
export function getStaticPaths() {
  return bjjMoves.map((move) => ({ params: { id: move.id }, props: { move } }))
}
export const GET: APIRoute = ({ props }) => Response.json(props.move)
