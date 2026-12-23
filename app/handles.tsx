import React, { useState } from "react";
import { shape, closed } from "../lib/cad";
import { ring, type Point, type Job } from "../lib/cam";
import type { Part } from "../lib/layout";
export function Handles({
  p,
  j,
  scale,
  commit,
  begin,
}: {
  p: Part;
  j: Job;
  scale: number;
  commit: (j: Job) => boolean;
  begin: (
    e: React.PointerEvent,
    move: (x: number, y: number) => void,
    end: (cancelled: boolean) => void,
  ) => void;
}) {
  const [draft, set] = useState<Job | null>(null);
  const { x, y, w, h } = p,
    r = 5 / scale,
    cx = x + w / 2,
    cy = y + h / 2;
  const top = y * scale < 32 ? y + h + 26 / scale : y - 26 / scale;
  function drag(e: React.PointerEvent, u: number, v: number, rotate = false) {
    const ox = x + w * (1 - u),
      oy = y + h * (1 - v);
    let result: Job | undefined;
    begin(
      e,
      (a, b) => {
        const dx = a / scale,
          dy = b / scale;
        const angle = rotate
            ? Math.atan2(dx * (cy - top), (top + dy - cy) * (top - cy))
            : 0,
          c = Math.cos(angle),
          s = Math.sin(angle);
        const kx =
            rotate || u === 0.5 || !w
              ? 1
              : Math.max(0.01, 1 + (dx * (2 * u - 1)) / w),
          ky =
            rotate || v === 0.5 || !h
              ? 1
              : Math.max(0.01, 1 + (dy * (2 * v - 1)) / h);
        try {
          result = {
            ...j,
            shapes: j.shapes.map((q, i) => {
              if (!p.ids.includes(i)) return q;
              const pts = ring(q);
              if (closed(q)) pts.pop();
              const fix = (n: number) => Math.round(n * 1e7) / 1e7;
              return shape(
                pts.map(([X, Y]): Point =>
                  rotate
                    ? [
                        fix(cx + (X - cx) * c - (Y - cy) * s),
                        fix(cy + (X - cx) * s + (Y - cy) * c),
                      ]
                    : [fix(ox + (X - ox) * kx), fix(oy + (Y - oy) * ky)],
                ),
                closed(q),
              );
            }),
          };
          set(result);
        } catch {
          result = undefined;
          set(null);
        }
      },
      (cancelled) => {
        set(null);
        if (!cancelled && result) commit(result);
      },
    );
  }
  return (
    <g stroke="#e96929" fill="white" strokeWidth={1.6 / scale}>
      <g pointerEvents="none">
        <rect x={x} y={y} width={w} height={h} fill="none" />
        <circle cx={cx} cy={cy} r={r * 0.55} fill="#e96929" />
        <line x1={cx} x2={cx} y1={top} y2={top < y ? y : y + h} />
        {draft &&
          p.ids.map((i) => (
            <path
              key={i}
              d={"M" + ring(draft.shapes[i]).join("L")}
              fill="#e9692918"
            />
          ))}
      </g>
      {[
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
        [0.5, 0],
        [0.5, 1],
        [0, 0.5],
        [1, 0.5],
      ].map(([u, v], i) => (
        <rect
          key={i}
          x={x + w * u - r}
          y={y + h * v - r}
          width={2 * r}
          height={2 * r}
          style={{
            cursor:
              u === 0.5
                ? "ns-resize"
                : v === 0.5
                  ? "ew-resize"
                  : u === v
                    ? "nwse-resize"
                    : "nesw-resize",
          }}
          onPointerDown={(e) => drag(e, u, v)}
        />
      ))}
      <circle
        cx={cx}
        cy={top}
        r={r * 1.25}
        fill="#e96929"
        style={{ cursor: "grab" }}
        onPointerDown={(e) => drag(e, 0, 0, true)}
      />
    </g>
  );
}
