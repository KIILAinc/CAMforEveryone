import { trace } from "../lib/cad";
import { preview } from "../lib/keep";
import React, { useMemo } from "react";
import {
  path,
  lines,
  defaultBit,
  grooveWidth,
  type Face,
  type Job,
} from "../lib/cam";

export function view(job: Job, angle: number, tilt: number) {
  const { w, h, t } = job,
    c = Math.cos(angle),
    s = Math.sin(angle),
    k = Math.sin(tilt),
    z = Math.cos(tilt);
  const W = Math.abs(w * c) + Math.abs(h * s),
    H = (Math.abs(w * s) + Math.abs(h * c)) * k + t * z;
  const project = (x: number, y: number, d: number) => [
    W / 2 + (x - w / 2) * c - (y - h / 2) * s,
    (H - t * z) / 2 + ((x - w / 2) * s + (y - h / 2) * c) * k + d * z,
  ];
  const [x, y] = project(0, 0, 0);
  return {
    W,
    H,
    z,
    project,
    mat: "matrix(" + [c, k * s, -s, k * c, x, y].join(" ") + ")",
  };
}
// A repeatable birch veneer texture in material coordinates.
function Grain({ w, h }: { w: number; h: number }) {
  return useMemo(() => {
    let seed = 4523;
    function random() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    const lines = [];
    for (let i = 0; i < 440; i++) {
      const x = random() * 1.1 - 0.05,
        y = random() * 1.6 - 0.6,
        len = 0.06 + random() * 0.96;
      let d = "";
      for (let j = 0; j <= 24; j++) {
        const v = y + (len * j) / 24;
        const u =
          x +
          0.011 * Math.sin(v * 10 + x * 14) +
          0.013 * Math.cos(5 * v + x * 12) +
          0.006 * Math.sin(22 * v + 9 * x) +
          0.0009 * random();
        d += (j ? "L" : "M") + (w * u).toFixed(1) + " " + (h * v).toFixed(1);
      }
      lines.push(
        <path
          key={i}
          d={d}
          fill="none"
          stroke={i % 3 ? "#9f622a" : "#fff9df"}
          opacity={0.025 + random() * 0.12}
          strokeWidth={(i % 18 === 0 ? 0.012 : 0.0007 + random() * 0.002) * w}
        />,
      );
    }
    return <g clipPath="url(#boardClip)">{lines}</g>;
  }, [w, h]);
}
export function Board({
  job,
  faces,
  v,
  selected,
  hover,
}: {
  job: Job;
  faces: Face[];
  v: ReturnType<typeof view>;
  selected: string;
  hover: string;
}) {
  const { w, h, t, ops } = job;
  const paths = useMemo(() => lines(job.shapes), [job.shapes]);
  const { W, H, mat, z, project } = v;
  const { cuts, plate: section } = useMemo(() => preview(job), [job]);
  const outline = "M0 0H" + w + "V" + h + "H0Z";
  const plate = (d: number) => section(d).map(path).join("");
  const depths = Array.from(new Set([...cuts.map((f) => f.depth), t, 0])).sort(
    (a, b) => b - a,
  );
  const points = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  const edges = points
    .map(([x, y], i) => [
      project(x, y, 0),
      project(...(points[(i + 1) % 4] as [number, number]), 0),
    ])
    .filter(([[x], [u]]) => x > u);
  return (
    <svg
      aria-label="加工後の立体形状"
      viewBox={"0 0 " + W + " " + H}
      width="100%"
      height="100%"
      overflow="visible"
    >
      <defs>
        <linearGradient id="veneer" x2="0.9" y2="0.35">
          {[
            "#e7c49a",
            "#f5d8ad",
            "#edd0a7",
            "#f6dfb9",
            "#ebcba0",
            "#f7deb5",
            "#eccda5",
          ].map((color, i) => (
            <stop key={i} offset={i / 6} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id="floor" x1="0" y1="0" x2="0.25" y2="1">
          <stop stopColor="#259d95" />
          <stop offset="1" stopColor="#7dd7c8" />
        </linearGradient>
        <clipPath id="boardClip">
          <rect width={w} height={h} />
        </clipPath>
        <clipPath id="solid">
          <path d={plate(0.001)} clipRule="evenodd" />
        </clipPath>
        <filter id="shade" x="-50%" y="-50%" width="200%" height="220%">
          <feGaussianBlur stdDeviation={W * 0.026} />
        </filter>
      </defs>
      <g
        transform={"translate(0 " + (t * z + W * 0.043) + ")"}
        filter="url(#shade)"
        opacity=".22"
      >
        <path transform={mat} d={plate(t)} fill="#493621" fillRule="evenodd" />
      </g>
      {depths.slice(0, -1).map((d, i) => {
        const bottom = d * z,
          top = depths[i + 1] * z,
          n = Math.ceil((bottom - top) * 1.6);
        const shape = plate(d);
        return (
          <g key={d}>
            <g transform={"translate(0 " + bottom + ") " + mat}>
              {cuts
                .filter((f) => f.depth === d && d < t)
                .map((f, i) => (
                  <path
                    key={i}
                    d={path(f.poly)}
                    fillRule="evenodd"
                    fill="url(#floor)"
                    stroke="#116d63"
                    strokeWidth="1"
                  />
                ))}
            </g>
            <defs>
              <path
                id={"slice" + i}
                d={shape}
                fillRule="evenodd"
                fill="#93633f"
                stroke="#93633f"
                strokeWidth=".4"
              />
            </defs>
            {Array.from({ length: Math.min(n, 320) }, (_, j) => (
              <use
                key={j}
                href={"#slice" + i}
                transform={
                  "translate(0 " +
                  (bottom - ((bottom - top) * j) / Math.min(n, 320)) +
                  ") " +
                  mat
                }
              />
            ))}
          </g>
        );
      })}
      {edges.map(([[a, b], [c, d]], i) => (
        <g key={i}>
          <polygon
            points={[
              [a, b],
              [c, d],
              [c, d + t * z],
              [a, b + t * z],
            ]
              .map((p) => p.join(","))
              .join(" ")}
            fill={d > b ? "#bd8d60" : "#d5a875"}
          />
          {Array.from({ length: 8 }, (_, j) => (
            <line
              key={j}
              x1={a}
              y1={b + (t * z * (j + 1)) / 9}
              x2={c}
              y2={d + (t * z * (j + 1)) / 9}
              stroke={j % 2 ? "#805936" : "#ffdda2"}
              strokeWidth={t * z * 0.066}
              opacity=".65"
            />
          ))}
        </g>
      ))}
      <g transform={mat}>
        <g clipPath="url(#solid)">
          <rect width={w} height={h} fill="url(#veneer)" />
          <Grain w={w} h={h} />
        </g>
        <path d={outline} fill="none" stroke="#d2a878" strokeWidth="1.3" />
        <g clipPath="url(#solid)">
          {paths.map((p, i) => {
            const a = ops[p.id],
              hot = hover === p.id || selected === p.id;
            if (!a && !hot) return null;
            const width = a ? grooveWidth(job.bit || defaultBit, a.depth) : 1;
            return (
              <g
                key={p.id}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
              >
                {a && (
                  <path
                    d={trace(job, i, p.d)}
                    stroke="#715036"
                    strokeWidth={width}
                  />
                )}
                <path
                  d={trace(job, i, p.d)}
                  stroke={hot ? "#3575cf" : "#ac7a49"}
                  strokeWidth={a ? width * 0.6 : 1}
                />
                {hot && (
                  <path
                    d={trace(job, i, p.d)}
                    stroke="#3575cf"
                    strokeWidth="1.4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </g>
            );
          })}
        </g>
        {faces.map((f) => {
          const op = ops[f.id],
            active = f.id === selected,
            over = hover === f.id;
          return (
            <path
              key={f.id}
              d={path(f.poly)}
              fillRule="evenodd"
              fill={
                over ? "#0badaa33" : op?.type === "laser" ? "#703d1e" : "none"
              }
              stroke={
                over
                  ? "#058777"
                  : op?.type === "cut"
                    ? "#cf5544"
                    : op?.type === "pocket"
                      ? "#087d73"
                      : op?.type === "laser"
                        ? "#673a1e"
                        : "none"
              }
              strokeWidth={active || over ? 3 : 1.3}
            />
          );
        })}
      </g>
    </svg>
  );
}
