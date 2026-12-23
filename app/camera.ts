import { useEffect, useRef, useState } from "react";
import type { Job } from "../lib/cam";
import { view } from "./board";
export const home = { angle: 0.58, tilt: 0.81, zoom: 1, x: 0, y: 0 };
type Camera = typeof home;
export const fit = (z: number) => Math.max(0.25, Math.min(16, z));
export function useCamera(
  j: Job,
  right: { ref: React.RefObject<HTMLDivElement | null>; w: number; h: number },
) {
  const [cam, C] = useState(home);
  const last = useRef(cam),
    raf = useRef<number>(0);
  const set = (c: Camera) => {
    last.current = c;
    if (!raf.current)
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        C(last.current);
      });
  };
  const v = view(j, cam.angle, cam.tilt);
  // Fixed world units per pixel: orbiting never changes magnification.
  const availableW = Math.max(1, right.w - (right.w < 280 ? 24 : 56)),
    availableH = Math.max(1, right.h - 55);
  const base = Math.min(
    availableW / Math.hypot(j.w, j.h),
    availableH / Math.hypot(j.w, j.h, j.t),
  );
  const sc = base * cam.zoom;
  function reset(angle = home.angle, tilt = home.tilt) {
    const q = view(j, angle, tilt);
    set({
      ...home,
      angle,
      tilt,
      zoom: fit(Math.min(availableW / q.W, availableH / q.H) / base),
    });
  }
  function zoomAt(factor: number, x = 0, y = 0) {
    const a = last.current,
      z = fit(a.zoom * factor),
      k = z / a.zoom;
    set({ ...a, zoom: z, x: x + (a.x - x) * k, y: y + (a.y - y) * k });
  }
  useEffect(() => {
    const el = right.ref.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!e.ctrlKey && !e.metaKey) {
        const old = last.current;
        set({
          ...old,
          angle: old.angle + e.deltaX * 0.006,
          tilt: Math.max(
            0.1,
            Math.min(Math.PI / 2, old.tilt - e.deltaY * 0.005),
          ),
        });
        return;
      }
      const r = el.getBoundingClientRect();
      zoomAt(
        Math.exp(
          -Math.sign(e.deltaY) *
            Math.min(0.4, Math.abs(e.deltaY) * (e.ctrlKey ? 0.012 : 0.0018)),
        ),
        e.clientX - r.left - r.width / 2,
        e.clientY - r.top - r.height / 2,
      );
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [right.ref]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  function orbit(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button > 2) return;
    e.preventDefault();
    const el = e.currentTarget,
      id = e.pointerId,
      r = el.getBoundingClientRect();
    el.setPointerCapture(id);
    const points = pointers.current,
      pan = e.shiftKey || e.button !== 0;
    points.set(id, { x: e.clientX, y: e.clientY });
    const track = (a: PointerEvent) => {
      const prev = points.get(id);
      if (a.pointerId !== id || !prev) return;
      const x = a.clientX,
        y = a.clientY,
        dx = x - prev.x,
        dy = y - prev.y,
        old = last.current;
      const other = [...points.entries()].find(([key]) => key !== id)?.[1];
      if (other) {
        const before = Math.hypot(prev.x - other.x, prev.y - other.y),
          after = Math.hypot(x - other.x, y - other.y);
        zoomAt(
          after / Math.max(1, before),
          (prev.x + other.x) / 2 - r.left - r.width / 2,
          (prev.y + other.y) / 2 - r.top - r.height / 2,
        );
        set({
          ...last.current,
          x: last.current.x + dx / 2,
          y: last.current.y + dy / 2,
        });
      } else if (pan || a.shiftKey)
        set({ ...old, x: old.x + dx, y: old.y + dy });
      else
        set({
          ...old,
          angle: old.angle - dx * 0.006,
          tilt: Math.max(0.1, Math.min(Math.PI / 2, old.tilt + dy * 0.005)),
        });
      points.set(id, { x, y });
    };
    const done = (a: PointerEvent) => {
      if (a.pointerId !== id) return;
      points.delete(id);
      el.removeEventListener("pointermove", track);
      el.removeEventListener("lostpointercapture", done);
    };
    el.addEventListener("pointermove", track);
    el.addEventListener("lostpointercapture", done);
  }
  return { cam, sc, v, orbit, reset, zoomAt, C: set };
}
