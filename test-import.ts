import { strict as assert } from "node:assert";
import { readFile, csv, drawing, dxf } from "./lib/importer";
import {
  validate,
  lines,
  grooveWidth,
  defaultBit,
  sample,
  opFor,
} from "./lib/cam";
import { legacy } from "./lib/illustrator";
import { readFileSync } from "node:fs";
const file = (s: string) => new File([readFileSync("samples/" + s)], s);
const a = (await readFile(file("panel.dxf"), sample)).job;
assert.equal(a.shapes.length, 3);
assert.equal(validate(a).length, 3);
assert.equal(a.shapes.filter((s) => s.closed).length, 2);
const b = (await readFile(file("lines.csv"), sample)).job;
assert.equal(b.shapes.length, 2);
assert.equal(validate(b).length, 1);
assert.equal(lines(b.shapes)[0].closed, false);
assert.equal(b.shapes[0].w, 400);
assert.equal(b.shapes[0].x, 50);
assert.equal(lines(b.shapes)[0].d.endsWith("Z"), false);
assert.equal(legacy("0 0 m\n20 0 L\n25 25 L\ns").at(0)?.closed, true);
assert.equal(csv("x,y\n20,30\n20,40\n\n10,80\n10,50").length, 2);
assert.throws(() => drawing(csv("x,y\n0,0\n1000,10"), "huge", sample));
assert.throws(() => validate({ ...b, ops: { P1: opFor("cut", 20) } }));
assert.throws(() => validate({ ...b, ops: { B: opFor("trace", 20) } }));
assert(
  Math.abs(grooveWidth({ ...defaultBit, kind: "v", angle: 90 }, 1) - 2) < 1e-6,
);
validate({
  ...b,
  ops: { P1: opFor("trace", 20) },
  bit: { ...defaultBit, kind: "ball" },
});
console.log("DXF, CSV, classic AI paths, bit width, and trace validation OK");
const ai = (await readFile(file("vector.ai"), sample)).job;
assert.equal(ai.shapes.length, 3);
assert.equal(ai.shapes.filter((s) => s.closed).length, 2);
assert.equal(validate(ai).length, 3);
assert(Math.abs(ai.shapes[0].w - 260) < 0.01);
console.log(
  "PDF-compatible AI test fixture: two contours, one open curve, dimensions OK",
);
