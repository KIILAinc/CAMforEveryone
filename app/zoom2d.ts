import { useEffect, useRef, useState, type RefObject } from "react";
import { fit } from "./camera";

const home = { z: 1, x: 0, y: 0 };
type View = typeof home;
type Point = { clientX: number; clientY: number };

export function zoomSheet(
  v: View,
  factor: number,
  x = 0,
  y = 0,
  dx = 0,
  dy = 0,
) {
  const z = fit(v.z * factor),
    ratio = z / v.z;
  return { z, x: x + dx + (v.x - x) * ratio, y: y + dy + (v.y - y) * ratio };
}

function midpoint([a, b]: Point[]) {
  return {
    clientX: (a.clientX + b.clientX) / 2,
    clientY: (a.clientY + b.clientY) / 2,
    span: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
  };
}

// Listen only on the drawing surface. React's passive wheel handler cannot
// cancel the browser's own zoom on a Mac trackpad.
export function bindSheetGestures(
  el: HTMLElement,
  update: (change: (v: View) => View) => void,
  cancelDrag: () => void,
) {
  const sheet = el.querySelector<HTMLElement>(".sheet")!;
  const points = new Map<number, Point>();
  let pinched = false,
    safariScale = 0;
  const zoom = (factor: number, p: Point, dx = 0, dy = 0) => {
    const rect = el.getBoundingClientRect(),
      style = getComputedStyle(sheet);
    // The sheet has a slightly different horizontal origin on small screens.
    const x =
        (p.clientX ?? rect.left + rect.width / 2) -
        rect.left -
        parseFloat(style.left),
      y =
        (p.clientY ?? rect.top + rect.height / 2) -
        rect.top -
        parseFloat(style.top);
    if (Number.isFinite(x + y + factor) && factor > 0)
      update((v) => zoomSheet(v, factor, x, y, dx, dy));
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (safariScale || points.size >= 2) return;
    const unit =
      e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
    const step = e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0015);
    zoom(Math.exp(-Math.max(-0.5, Math.min(0.5, step))), e);
  };
  const safari = (e: Event) => {
    e.preventDefault();
    const g = e as Event & Point & { scale: number };
    if (e.type === "gestureend") {
      safariScale = 0;
      return;
    }
    if (e.type === "gesturestart") {
      safariScale = 1;
      return;
    }
    if (safariScale && g.scale > 0 && !points.size) {
      zoom(g.scale / safariScale, g);
      safariScale = g.scale;
    }
  };
  const down = (e: PointerEvent) => {
    if (!points.size) pinched = false;
    if (e.pointerType !== "touch") return;
    points.set(e.pointerId, e);
    if (points.size < 2) return;
    e.preventDefault();
    e.stopPropagation();
    pinched = true;
    cancelDrag();
    for (const id of points.keys()) el.setPointerCapture(id);
  };
  const move = (e: PointerEvent) => {
    if (!points.has(e.pointerId)) return;
    const before = points.size === 2 ? midpoint([...points.values()]) : null;
    points.set(e.pointerId, e);
    if (!before) return;
    const after = midpoint([...points.values()]);
    zoom(
      after.span / before.span,
      before,
      after.clientX - before.clientX,
      after.clientY - before.clientY,
    );
  };
  const up = (e: PointerEvent) => {
    points.delete(e.pointerId);
  };
  const click = (e: MouseEvent) => {
    if (pinched && e.detail) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const controller = new AbortController();
  const opts = { passive: false, signal: controller.signal };
  el.addEventListener("wheel", wheel, opts);
  for (const name of ["gesturestart", "gesturechange", "gestureend"])
    el.addEventListener(name, safari, opts);
  const capture = { ...opts, capture: true };
  el.addEventListener("pointerdown", down, capture);
  el.addEventListener("pointermove", move, capture);
  el.addEventListener("pointerup", up, capture);
  el.addEventListener("pointercancel", up, capture);
  el.addEventListener("click", click, capture);
  return () => controller.abort();
}

export function useSheetView(ref: RefObject<HTMLDivElement | null>) {
  const [view, set] = useState(home);
  const cancelTouch = useRef<(() => void) | null>(null);
  useEffect(
    () => bindSheetGestures(ref.current!, set, () => cancelTouch.current?.()),
    [ref],
  );
  return {
    view,
    cancelTouch,
    reset2: () => set(home),
    zoom2: (n: number) => set((v) => zoomSheet(v, n)),
    pan2: (x: number, y: number) => set((v) => ({ ...v, x, y })),
  };
}
