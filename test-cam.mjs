import assert from "node:assert/strict";
import { sample, validate, regions, inside, opFor } from "./lib/cam.ts";
const faces = validate(sample);
assert.deepEqual(
  faces.map((f) => f.id),
  ["A", "A+B", "B"],
);
for (const [id, p] of Object.entries({
  A: [300, 240],
  "A+B": [242, 442],
  B: [100, 460],
})) {
  assert.deepEqual(
    faces.filter((f) => inside(p, f.poly)).map((f) => f.id),
    [id],
  );
}
assert.equal(opFor("pocket", 20, 32).depth, 19.9);
assert.throws(() =>
  validate({ ...sample, ops: { A: { type: "pocket", depth: 20 } } }),
);
const inner = regions([
  { kind: "rect", x: 0, y: 0, w: 400, h: 400 },
  { kind: "ellipse", x: 100, y: 100, w: 200, h: 200 },
]);
assert.equal(inner.length, 2);
assert.equal(inner[0].poly.length, 2);
const cross = regions([
  { kind: "rect", x: 0, y: 150, w: 400, h: 100 },
  { kind: "rect", x: 150, y: 0, w: 100, h: 400 },
]);
assert.equal(cross.length, 5);
for (const f of [...cross, ...inner, ...faces])
  assert(inside(f.center, f.poly));
console.log(
  "3 independent regions, disconnected areas, nested contours and depth limits OK",
);
