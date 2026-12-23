import { loadJob, saveJob } from "../../../lib/jobs";
export const dynamic = "force-dynamic";
async function handle(req: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    if (!req.headers.get("oai-authenticated-user-id"))
      return Response.json(
        { error: "ログインが必要です。" },
        { status: 401, headers },
      );
    const { owner, revision, job } = await loadJob(req);
    if (req.method === "GET")
      return Response.json({ revision, job }, { headers });
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      return new Response(null, { status: 415 });
    const body = (await req.json()) as { revision: number; job: typeof job };
    if (body.revision !== revision)
      return Response.json({ revision, job }, { status: 409, headers });
    return Response.json(
      { revision: await saveJob(owner, revision, body.job) },
      { headers },
    );
  } catch (err) {
    return Response.json(
      { error: (err as Error).message },
      { status: 400, headers },
    );
  }
}
export { handle as GET, handle as POST };
