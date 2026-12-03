import { bjjCatalog } from "@/data/bjj"
export function GET() {
  return Response.json({
    schemaVersion: 1,
    rigId: "bjj-humanoid-v1",
    moves: bjjCatalog,
  })
}
