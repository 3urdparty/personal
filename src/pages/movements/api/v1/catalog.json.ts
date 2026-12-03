import { movementCatalog } from "@/data/movements"
export const GET = () =>
  Response.json({
    schemaVersion: 2,
    rigId: "humanoid-v1",
    movements: movementCatalog,
  })
