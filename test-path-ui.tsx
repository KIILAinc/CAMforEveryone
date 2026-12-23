import React from "react";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import Page from "./app/page";
import { PathEditor, type Command } from "./app/path-editor";
import { shape } from "./lib/cad";
import { findChain, joinPaths } from "./lib/join";
import { sample, validate, type Point } from "./lib/cam";
const html = renderToStaticMarkup(<Page />);
assert.equal(html.split("M3 14 21 5 39 14 21 23Z").length - 1, 5);
assert(!html.includes("transformbar"));
const cap = (x: number, s: number) =>
  shape(
    Array.from({ length: 33 }, (_, k): Point => [
      x + s * 20 * Math.sin((Math.PI * k) / 32),
      40 - 20 * Math.cos((Math.PI * k) / 32),
    ]),
    false,
  );
const a = cap(30, -1),
  b = cap(90, 1);
b.points!.unshift([30, 20]);
b.points!.push([30, 60]);
const shapes = [a, shape(b.points!, false)];
const chain = findChain(shapes, 0, 0.1)!;
assert(chain.loop);
assert.equal(chain.seams.length, 2);
const { job } = joinPaths({ ...sample, shapes, ops: {} }, chain);
assert.equal(job.shapes.length, 1);
assert.equal(validate(job).length, 1);
assert.equal(job.shapes[0].points!.length, 66);
const show = (cmd: Command | null) =>
  renderToStaticMarkup(
    <PathEditor
      cmd={cmd}
      choose={() => {}}
      close={() => {}}
      selected={a}
      tolerance="0.1"
      setTolerance={() => {}}
      chain={cmd === "結合" ? chain : null}
      apply={() => {}}
      join={() => {}}
    />,
  );
assert(!html.includes('aria-label="長方形"'));
assert(!html.includes('aria-label="楕円"'));
assert(html.includes('aria-controls="path-menu"'));
const pane = html.slice(
  html.indexOf('class="pane two"'),
  html.indexOf('class="pane three"'),
);
assert(pane.includes('id="path-menu"'));
assert(pane.indexOf('id="path-menu"') < pane.indexOf("2D加工領域"));
assert(
  !html.slice(html.indexOf("<aside")).split("</aside>")[0].includes("パス編集"),
);
for (const name of ["結合", "トリム", "延長", "オフセット"])
  assert(show(null).includes('aria-label="' + name + '"'));
assert(!show(null).includes("<input"));
assert.match(show("結合"), /2 本を結合/);
assert.match(show("結合"), /端点の許容差/);
assert(!show("結合").includes("編集距離"));
assert(!show("トリム").includes("<input"));
assert.match(show("延長"), /始点/);
assert(!show("オフセット").includes("終点"));
console.log("Server-rendered icons, panel controls and two-seam capsule OK");
