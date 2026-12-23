import { arrange, transform, parts } from "./lib/layout";
import { sample, validate, defaultBit, type Job } from "./lib/cam";
import assert from "node:assert/strict";
const j: Job = {
  ...sample,
  shapes: [
    { kind: "rect", x: 45, y: 50, w: 100, h: 50 },
    { kind: "ellipse", x: 55, y: 60, w: 10, h: 10 },
    { kind: "rect", x: 300, y: 400, w: 60, h: 90 },
  ],
};
for (const diameter of [3, 6, 9.5]) {
  const n = arrange({ ...j, bit: { ...defaultBit, diameter } });
  validate(n);
  assert.deepEqual(
    n.shapes.map((s) => [s.x, s.y]),
    [
      [0, 0],
      [10, 10],
      [100 + 2 * diameter, 0],
    ],
  );
  assert.equal(parts(n).length, 2);
}
for (const angle of [-15, 15, 90])
  validate(transform(j, parts(j)[0], 20, 50, 1.1, angle));
assert.throws(() => arrange({ ...j, w: 110, h: 100 }));
validate(arrange(sample));
