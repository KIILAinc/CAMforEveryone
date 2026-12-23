import { preview } from "./lib/keep";
import { validate, sample, inside, regions } from "./lib/cam";
import assert from "node:assert/strict";
for (const f of regions(sample.shapes)) {
  for (const tabs of [false, true]) {
    const job = {
      ...sample,
      ops: { [f.id]: { type: "keep" as const, tabs, depth: 20, name: "外周" } },
    };
    validate(job);
    const p = preview(job);
    assert(p.plate(20).some((poly) => inside(f.center, poly)));
    console.log(f.id, tabs, p.routes[0].bridges.length);
  }
}
const job = {
  ...sample,
  shapes: [{ kind: "rect" as const, x: 20, y: 20, w: 100, h: 100 }],
  ops: { A: { type: "keep" as const, depth: 20, tabs: true } },
};
const p = preview(job);
assert.equal(p.routes[0].bridges.length, 4);
assert(p.plate(20).some((poly) => inside([70, 17], poly)));
assert(!p.plate(10).some((poly) => inside([70, 17], poly)));
assert(!p.plate(20).some((poly) => inside([40, 17], poly)));
assert(p.plate(20).some((poly) => inside([40, 13], poly)));
