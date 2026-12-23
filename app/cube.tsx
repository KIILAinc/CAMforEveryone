import React, { useRef } from "react";
import { useCamera } from "./camera";
export function Cube({
  cam,
  orbit,
  reset,
}: Pick<ReturnType<typeof useCamera>, "cam" | "orbit" | "reset">) {
  const start = useRef({ x: 0, y: 0, face: "" });
  const a = cam.angle,
    c = Math.cos(a),
    s = Math.sin(a),
    k = Math.sin(cam.tilt),
    z = Math.cos(cam.tilt);
  const project = ([x, y, h]: number[]) => [
    36 + 18 * (x * c - y * s),
    36 + 18 * ((x * s + y * c) * k - h * z),
  ];
  const square = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const faces = [
    { label: "上", points: square.map((p) => [...p, 1]), angle: 0 },
    ...square
      .map(([x, y], i) => {
        const [u, v] = square[(i + 1) % 4];
        return {
          label: ["背", "右", "前", "左"][i],
          points: [
            [x, y, 1],
            [u, v, 1],
            [u, v, -1],
            [x, y, -1],
          ],
          angle: [Math.PI, Math.PI / 2, 0, -Math.PI / 2][i],
        };
      })
      .filter((f) => Math.cos(a - f.angle) > 1e-6),
  ];
  return (
    <div
      className="cube"
      title="ドラッグで回転・面をクリックして視点を変更"
      onPointerDown={(e) => {
        start.current = {
          x: e.clientX,
          y: e.clientY,
          face: (e.target as Element).getAttribute("data-face") || "",
        };
        orbit(e);
      }}
      onPointerUp={(e) => {
        const f = faces.find((f) => f.label === start.current.face);
        if (
          f &&
          Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) <
            4
        )
          reset(f.angle, f.label === "上" ? Math.PI / 2 : 0.1);
      }}
    >
      <svg viewBox="0 0 72 72">
        {faces.map((f) => {
          const pts = f.points.map(project),
            mid = (n: number) => pts.reduce((a, p) => a + p[n] / 4, 0);
          return (
            <g key={f.label}>
              <polygon
                data-face={f.label}
                points={pts.join(" ")}
                stroke="#486878"
                fill={
                  f.label === "上"
                    ? "#f5ffff"
                    : f.label === "前"
                      ? "#c5dce8"
                      : "#95b8cb"
                }
              />
              <text
                pointerEvents="none"
                textAnchor="middle"
                x={mid(0)}
                y={mid(1) + 4}
                fontSize={11}
                fill="#173a49"
              >
                {f.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
