import { legacyRig } from "@/lib/movement/rig"
export function GET() {
  return Response.json(legacyRig)
}
