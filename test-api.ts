import assert from "node:assert/strict";
import * as mcp from "./app/mcp/route";
import * as api from "./app/api/job/route";
process.env.CAM_STORAGE = "memory";
async function run() {
  const req = (data: unknown, owner = "x") =>
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "oai-authenticated-user-id": owner,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  async function call(
    method: string,
    name?: string,
    args?: unknown,
    owner?: string,
  ) {
    const r = await mcp.POST(
      req(
        { jsonrpc: "2.0", method, id: 1, params: { name, arguments: args } },
        owner,
      ),
    );
    return ((await r.json()) as any).result;
  }
  async function tool(name: string, a = {}, owner = "x") {
    const r = await call("tools/call", name, a, owner);
    if (r.isError) throw new Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  }
  console.log(await call("server/discover"));
  console.log((await call("tools/list")).tools.map((t:{name:string}) => t.name));
  const j = await tool("get_cam_project");
  assert.equal(j.regions.length, 3);
  const b = await tool("set_cam_region", {
    region: "A+B",
    operation: "pocket",
    depth: 8.5,
    revision: 0,
  });
  assert.equal(b.job.ops.A.depth, 6);
  assert.equal(b.job.ops["A+B"].depth, 8.5);
  const get = async () =>
    await (
      await api.GET(
        new Request("http://localhost/api/job", {
          headers: { "oai-authenticated-user-id": "x" },
        }),
      )
    ).json();
  const read = await get();
  assert.equal(read.job.ops["A+B"].depth, 8.5);
  read.job.ops["A+B"].depth = 10.3;
  assert.equal((await api.POST(req(read))).status, 200);
  assert.equal((await tool("get_cam_project")).job.ops["A+B"].depth, 10.3);
  assert.equal((await api.POST(req(read))).status, 409);

  await assert.rejects(
    tool("set_cam_region", {
      region: "A",
      operation: "pocket",
      depth: 20,
      revision: 2,
    }),
  );
  const stock = await tool("set_cam_stock", {
    revision: 2,
    w: 500,
    h: 800,
    t: 30,
  });
  assert.equal(stock.job.t, 30);
  const drawing = await tool("replace_cam_drawing", {
    revision: 3,
    name: "test",
    w: 100,
    h: 120,
    t: 20,
    shapes: [{ kind: "rect", x: 5, y: 5, w: 60, h: 60 }],
  });
  assert.equal(drawing.regions.length, 1);
  const traced = await tool("set_cam_region", {
    revision: 4,
    region: "P1",
    operation: "trace",
    depth: 1.5,
  });
  assert.equal(traced.job.ops.P1.depth, 1.5);
  const bit = await tool("set_cam_bit", {
    revision: 5,
    kind: "v",
    angle: 60,
    diameter: 5,
  });
  assert.equal(bit.job.bit.kind, "v");
  assert.equal((await get()).job.bit.diameter, 5);
  await assert.rejects(tool("set_cam_bit", { revision: 6, diameter: -1 }));
  console.log(
    "MCP ⇄ browser job API, in-memory project, conflict handling, geometry + depth checks OK",
  );
}
await run();
