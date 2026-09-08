export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    {
      status: "ok",
      service: "lumio-admin",
      revision: process.env.LUMIO_ADMIN_REVISION || "local",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
