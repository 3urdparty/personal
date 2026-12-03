import { legacyMovementSchema } from "@/lib/movement/schema"
export function GET() {
  return Response.json(legacyMovementSchema)
}
