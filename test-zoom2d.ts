import assert from "node:assert/strict";
import { bindSheetGestures, zoomSheet } from "./app/zoom2d";

const base = { z: 1, x: 0, y: 0 };
let view = base,
  cancels = 0;
const stage = Object.assign(new EventTarget(), {
  getBoundingClientRect: () => ({ left: 20, top: 30, width: 400, height: 400 }),
  querySelector: () => ({}),
  setPointerCapture: (_id: number) => {},
});
const original = globalThis.getComputedStyle;
globalThis.getComputedStyle = () =>
  ({ left: "200px", top: "196px" }) as CSSStyleDeclaration;
const detach = bindSheetGestures(
  stage as unknown as HTMLElement,
  (fn) => {
    view = fn(view);
  },
  () => cancels++,
);
const send = (name: string, extra: Record<string, unknown> = {}) => {
  const e = Object.assign(new Event(name, { cancelable: true }), {
    clientX: 270,
    clientY: 126,
    ...extra,
  });
  stage.dispatchEvent(e);
  return e.defaultPrevented;
};
const wheel = (deltaY: number) =>
  send("wheel", { ctrlKey: true, deltaY, deltaMode: 0 });
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8);
assert(wheel(-18));
assert(view.z > 1);
close((50 - view.x) / view.z, 50);
close((-100 - view.y) / view.z, -100);
assert(wheel(18));
close(view.z, 1);
assert(send("gesturestart"));
assert(send("gesturechange", { scale: 1.2 }));
assert(wheel(-18));
assert(send("gesturechange", { scale: 1.5 }));
assert(send("gestureend"));
close(view.z, 1.5);
assert.equal(zoomSheet(view, 100).z, 16);
assert.equal(zoomSheet(view, 0.01).z, 0.25);
view = base;
const touch = (type: string, pointerId: number, clientX: number) =>
  send("pointer" + type, {
    pointerType: "touch",
    pointerId,
    clientX,
    clientY: 226,
  });
touch("down", 1, 170);
assert(touch("down", 2, 270));
touch("move", 2, 370);
assert.deepEqual(view, { z: 2, x: 50, y: 0 });
assert.equal(cancels, 1);
touch("up", 1, 170);
touch("cancel", 2, 370);
assert(send("click", { detail: 1 }));
touch("down", 3, 120);
touch("up", 3, 120);
assert(!send("click", { detail: 1 }));
detach();
assert(!wheel(-18));
assert.deepEqual(view, { z: 2, x: 50, y: 0 });
globalThis.getComputedStyle = original;
console.log(
  "2D wheel cancellation, anchor, Safari scale, two-touch zoom, drag and click suppression, teardown OK",
);
