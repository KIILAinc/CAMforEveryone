import assert from "node:assert/strict";
import { shape } from "./lib/cad";
import { findChain, joinPaths } from "./lib/join";
import {
  validate,
  sample,
  ring,
  type Point,
  type Shape,
  type Job,
} from "./lib/cam";
const line = (...p: Point[]) => shape(p, false);
const A = line([30, 10], [70, 10]),
  B = line([70, 50], [90, 30], [70, 10]),
  C = line([30, 50], [70, 50]),
  D = line([30, 10], [10, 30], [30, 50]);
const make = (shapes: Shape[], ops: Job["ops"] = {}) => ({
  ...sample,
  shapes,
  ops,
});
for (const order of [
  [A, C, B, D],
  [B, D, C, A],
  [C, B, A, D],
]) {
  for (let i = 0; i < 4; i++) {
    const c = findChain(order, i, 0.1)!;
    assert.equal(c.segments.length, 4);
    assert.equal(c.seams.length, 4);
    assert(c.loop);
    const { job } = joinPaths(make(order), c);
    assert.equal(job.shapes.length, 1);
    assert.equal(job.shapes[0].points!.length, 6);
    assert.equal(validate(job)[0].area, 2400);
  }
}
const middle = line([20, 10], [10, 10]),
  left = line([0, 10], [10, 10]),
  right = line([20.05, 10], [40, 10]);
const shapes = [
  left,
  middle,
  sample.shapes[0],
  right,
  line([30, 70], [90, 70]),
];
const j = make(shapes, {
  C: { type: "cut", depth: 20 },
  P5: { type: "trace", depth: 1, name: "test" },
});
const c = findChain(shapes, 1, 0.1)!;
const result = joinPaths(j, c).job;
validate(result);
assert.equal(result.ops.B.type, "cut");
assert.equal(result.ops.P3.name, "test");
assert.deepEqual(
  ring(result.shapes[0]).map(([x]) => x),
  [40, 20.05, 10, 0],
);
assert(!result.shapes[0].closed);
assert.equal(findChain(shapes, 1, 0.01)!.segments.length, 2);
const fork = findChain([left, middle, line([10, 10], [10, 30])], 0, 0.1)!;
assert(fork.branch);
assert.equal(fork.segments.length, 1);
assert.equal(
  findChain([left, line([5, 0], [5, 20])], 0, 0.1)!.segments.length,
  1,
);
assert.throws(() =>
  joinPaths(make(shapes, { P1: { type: "trace", depth: 1 } }), c),
);
console.log(
  "Join: reversed, unordered, open, loop, tolerance, branches, crossing and operation remapping OK",
);
