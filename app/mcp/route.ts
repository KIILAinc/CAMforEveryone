import { loadJob, saveJob } from "../../lib/jobs";
import { opFor, validate, lines, defaultBit } from "../../lib/cam";
const number = { type: "number" },
  revision = {
    type: "integer",
    description: "Revision returned by get_cam_project",
  };
const schema = (properties: object, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const shape = schema({
  kind: { type: "string", enum: ["rect", "ellipse"] },
  x: number,
  y: number,
  w: number,
  h: number,
});
const tools = [
  {
    name: "get_cam_project",
    description:
      "KIILA CAMの現在の材料、図形、加工、独立した領域IDと中心座標(mm)を取得します。左上原点、右がX正、下がY正。",
    inputSchema: schema({}),
    annotations: { readOnlyHint: true },
  },
  {
    name: "set_cam_region",
    description:
      "現在の板の1領域にポケット・切り抜き・切り残し（keep）・レーザー彫刻を設定、または解除します。なぞり彫りはpathsのP番号をregionに、traceをoperationに指定します。ポケットとなぞり彫りは板厚未満のdepth(mm)が必要です。実機操作はしません。",
    inputSchema: schema(
      {
        revision,
        region: { type: "string" },
        operation: {
          type: "string",
          enum: ["pocket", "cut", "keep", "trace", "laser", "clear"],
        },
        depth: number,
      },
      ["revision", "region", "operation"],
    ),
  },
  {
    name: "set_cam_bit",
    description:
      "全ルーター加工に共通のビット情報を更新します。diameterとstepはmm、angleは度、feedはmm/min、rpmは回転数。",
    inputSchema: schema(
      {
        revision,
        kind: { type: "string", enum: ["flat", "ball", "v"] },
        diameter: number,
        step: number,
        angle: number,
        flutes: number,
        feed: number,
        rpm: number,
      },
      ["revision"],
    ),
  },
  {
    name: "set_cam_stock",
    description:
      "材料の幅、高さ、厚さ(mm)を変更します。既存の図形とポケットを維持できる範囲で指定します。",
    inputSchema: schema({ revision, w: number, h: number, t: number }),
  },
  {
    name: "replace_cam_drawing",
    description:
      "明示的な作図依頼に使用します。現在の図面と加工を置き換えます。図形は左上x,yと幅w,高さh(mm)で最大16個。",
    inputSchema: schema({
      revision,
      name: { type: "string" },
      w: number,
      h: number,
      t: number,
      shapes: { type: "array", maxItems: 16, items: shape },
    }),
    annotations: { destructiveHint: true },
  },
];
export async function POST(req: Request) {
  const { method, id, params } = (await req.json()) as {
    method: string;
    id?: string | number;
    params: { name: string; arguments: any };
  };
  const reply = (result: unknown) =>
    Response.json({ jsonrpc: "2.0", id, result });
  const capabilities = { tools: {} };
  if (method === "server/discover")
    return reply({
      supportedVersions: ["2026-07-28"],
      capabilities,
      serverInfo: { name: "kiila-cam", version: "2.0.0" },
    });
  if (method === "initialize")
    return reply({
      protocolVersion: "2025-06-18",
      capabilities,
      serverInfo: { name: "kiila-cam", version: "2.0.0" },
    });
  if (method.startsWith("notifications/"))
    return new Response(null, { status: 202 });
  if (method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools });
  if (method !== "tools/call")
    return Response.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: "Method not found" },
    });
  const response = (text: string, isError = false) =>
    reply({ content: [{ type: "text", text }], isError });
  try {
    const row = await loadJob(req);
    let { revision, job } = row;
    if (params.name !== "get_cam_project") {
      const a = params.arguments;
      if (a.revision !== revision)
        throw Error("get_cam_project で最新版を確認してください。");
      if (params.name === "set_cam_region") {
        const isPath = lines(job.shapes).some((p) => p.id === a.region);
        if (
          !((a.operation === "trace" || a.operation === "clear") && isPath) &&
          !validate(job).some((f) => f.id === a.region)
        )
          throw Error("該当する領域がありません。");
        const previous = job.ops[a.region];
        if (a.operation === "clear") delete job.ops[a.region];
        else if (a.operation === "pocket" || a.operation === "trace")
          job.ops[a.region] = { type: a.operation, depth: a.depth };
        else if (["cut", "keep", "laser"].includes(a.operation))
          job.ops[a.region] = opFor(a.operation, job.t);
        else throw Error("未対応の加工です。");
        if (previous && job.ops[a.region]) {
          if (previous.name) job.ops[a.region].name = previous.name;
          if (previous.type === "keep" && a.operation === "keep")
            job.ops[a.region].tabs = previous.tabs;
        }
      } else if (params.name === "set_cam_bit") {
        const bit = { ...(job.bit || defaultBit) };
        for (const k of Object.keys(defaultBit))
          if (a[k] !== undefined) Object.assign(bit, { [k]: a[k] });
        job = { ...job, bit };
      } else if (params.name === "set_cam_stock") {
        job = { ...job, w: a.w, h: a.h, t: a.t };
        for (const op of Object.values(job.ops))
          if (op.type === "cut" || op.type === "keep") op.depth = job.t;
      } else if (params.name === "replace_cam_drawing") {
        job = {
          bit: job.bit,
          name: a.name,
          w: a.w,
          h: a.h,
          t: a.t,
          shapes: a.shapes,
          ops: {},
        };
      } else throw Error("Unknown tool");
      revision = await saveJob(row.owner, revision, job);
    }
    return response(
      JSON.stringify({
        revision,
        job: {
          ...job,
          bit: job.bit || defaultBit,
          shapes: job.shapes.map(({ points, ...shape }) => ({
            ...shape,
            pointCount: points?.length,
          })),
        },
        paths: lines(job.shapes).map(({ id, closed }) => ({ id, closed })),
        regions: validate(job).map(({ poly, ...f }) => ({
          ...f,
          center: f.center.map((n) => Math.round(n * 100) / 100),
        })),
      }),
    );
  } catch (err) {
    return response((err as Error).message, true);
  }
}
