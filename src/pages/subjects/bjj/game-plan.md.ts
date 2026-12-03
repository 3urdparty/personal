import source from "@/data/bjj-game-plan.md?raw"
export const GET = () =>
  new Response(source, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
