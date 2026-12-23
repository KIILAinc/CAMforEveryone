import assert from "node:assert/strict";
import { modify, parallel, shape, trace } from "./lib/cad";
import { sample, validate, type Job } from "./lib/cam";
const line = shape(
  [
    [10, 50],
    [100, 50],
  ],
  false,
);
const box = shape(
  [
    [30, 30],
    [80, 30],
    [80, 70],
    [30, 70],
  ],
  true,
);
const j: Job = { ...sample, ops: {}, shapes: [line, box] };
const t = modify(j, 0, "トリム", 0, [50, 50])!;
validate(t);
assert.equal(t.shapes.length, 3);
assert.equal(t.shapes[0].w, 20);
assert.equal(t.shapes[2].x, 80);
const u = modify(j, 1, "トリム", 0, [50, 30])!;
validate(u);
assert.equal(u.shapes[1].h, 20);
assert.equal(modify(j, 0, "終点", 10)!.shapes[0].w, 100);
assert.equal(modify(j, 0, "始点", 5)!.shapes[0].x, 5);
assert.equal(parallel(box, 3).w, 56);
assert.equal(parallel(box, -3).w, 44);
assert.equal(
  modify(
    {
      ...j,
      shapes: [
        shape(
          [
            [0, 0],
            [20, 0],
            [20, 20],
          ],
          false,
        ),
      ],
    },
    0,
    "閉じる",
    0,
  )!.shapes[0].closed,
  true,
);
for (const side of ["inside", "center", "outside"] as const) {
  j.ops.P2 = { type: "trace", depth: 1, side };
  validate(j);
  assert(
    trace(j, 1, "orig").startsWith(
      side === "center" ? "orig" : side === "inside" ? "M33,33" : "M27,27",
    ),
  );
}
