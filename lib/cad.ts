import {
  ring,
  defaultBit,
  grooveWidth,
  regions,
  type Job,
  type Point,
  type Shape,
} from "./cam";
import { bounds } from "./layout";
export const closed = (s: Shape) => s.kind !== "path" || !!s.closed;
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const add = (a: Point, b: Point, k = 1): Point => [
  a[0] + k * b[0],
  a[1] + k * b[1],
];
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const unit = (a: Point): Point => {
  const n = Math.hypot(...a);
  if (!n) throw Error("重複した頂点があります");
  return [a[0] / n, a[1] / n];
};
export function shape(points: Point[], closed: boolean): Shape {
  points = points.filter(
    (p, i) => !i || Math.hypot(...sub(p, points[i - 1])) > 1e-7,
  );
  if (closed && Math.hypot(...sub(points[0], points.at(-1)!)) < 1e-7)
    points.pop();
  if (points.length < (closed ? 3 : 2)) throw Error("頂点が不足しています");
  return { kind: "path", closed, points, ...bounds(points) };
}
export function parallel(s: Shape, d: number) {
  const r = ring(s),
    loop = closed(s);
  if (loop && r.reduce((v, p, i) => (i ? v + cross(r[i - 1], p) : 0), 0) < 0)
    d = -d;
  const normals = r.slice(1).map((p, i): Point => {
    const [x, y] = unit(sub(p, r[i]));
    return [y, -x];
  });
  const pts = (loop ? r.slice(0, -1) : r).map((p, i) => {
    const a = normals[i - 1] ?? (loop ? normals.at(-1)! : normals[0]),
      b = normals[i] ?? a;
    if (1 + dot(a, b) < 0.001)
      throw Error("折り返しが急なためオフセットできません");
    return add(p, add(a, b), d / (1 + dot(a, b)));
  });
  if (
    normals.some(
      (_, i) =>
        dot(sub(pts[(i + 1) % pts.length], pts[i]), sub(r[i + 1], r[i])) <= 0,
    )
  )
    throw Error("オフセット幅が大きすぎます");
  return shape(pts, loop);
}
export function trace(j: Job, i: number, original: string) {
  const o = j.ops["P" + (i + 1)];
  if (!o?.side || o.side === "center") return original;
  try {
    return (
      "M" +
      ring(
        parallel(
          j.shapes[i],
          ((o.side === "inside" ? -1 : 1) *
            grooveWidth(j.bit || defaultBit, o.depth)) /
            2,
        ),
      ).join("L")
    );
  } catch {
    return "";
  }
}
function trim(j: Job, i: number, hit: Point) {
  const s = j.shapes[i],
    r = ring(s),
    n = r.length - 1,
    loop = closed(s),
    cuts: number[] = [];
  let nearest = Infinity,
    pos = 0;
  const others = j.shapes.filter((_, k) => k !== i).map(ring);
  for (let k = 0; k < n; k++) {
    const p = r[k],
      v = sub(r[k + 1], p),
      u = Math.max(0, Math.min(1, dot(sub(hit, p), v) / dot(v, v))),
      dist = Math.hypot(...sub(hit, add(p, v, u)));
    if (dist < nearest) {
      pos = k + u;
      nearest = dist;
    }
    for (const q of others)
      for (let l = 1; l < q.length; l++) {
        const w = sub(q[l], q[l - 1]),
          den = cross(v, w);
        if (Math.abs(den) < 1e-10) continue;
        const a = sub(q[l - 1], p),
          t = cross(a, w) / den,
          h = cross(a, v) / den;
        if (t >= -1e-8 && t <= 1 + 1e-8 && h >= -1e-8 && h <= 1 + 1e-8) {
          const b = k + Math.min(1, Math.max(0, t));
          if (loop) cuts.push(b % n);
          else if (b > 1e-7 && b < n - 1e-7) cuts.push(b);
        }
      }
  }
  const sorted = cuts
    .sort((a, b) => a - b)
    .filter((v, i) => !i || v - cuts[i - 1] > 1e-7);
  if (sorted.length < (loop ? 2 : 1))
    throw Error("他の図形との交点が足りません");
  function slice(a: number, b: number) {
    const at = (t: number) => {
      if (t === n) return r[n];
      const k = Math.floor(t) % n;
      return add(r[k], sub(r[k + 1], r[k]), t % 1);
    };
    const pts = [at(a)];
    for (let m = Math.floor(a) + 1; m < b; m++) pts.push(r[m % n]);
    pts.push(at(b));
    return shape(pts, false);
  }
  const left = sorted.filter((v) => v <= pos).at(-1),
    right = sorted.find((v) => v > pos);
  if (loop)
    return [slice(right ?? sorted[0] + n, (left ?? sorted.at(-1)! - n) + n)];
  return [
    ...(left ? [slice(0, left)] : []),
    ...(right ? [slice(right, n)] : []),
  ];
}
export function modify(j: Job, i: number, cmd: string, d: number, hit?: Point) {
  const s = j.shapes[i],
    shapes = [...j.shapes],
    ops = { ...j.ops };
  if (cmd === "トリム") {
    const [first, ...more] = trim(j, i, hit!);
    shapes[i] = first;
    shapes.push(...more);
  } else if (cmd === "オフセット") {
    if (!d) throw Error("距離を入力してください");
    shapes.push(parallel(s, d));
  } else {
    if (closed(s)) throw Error("開いたパスを選択してください");
    const pts = [...ring(s)];
    if (cmd === "閉じる") shapes[i] = shape(pts, true);
    else {
      if (!(d > 0)) throw Error("延長距離は正の値で指定してください");
      if (cmd === "始点") pts.reverse();
      const last = pts.at(-1)!;
      pts[pts.length - 1] = add(last, unit(sub(last, pts.at(-2)!)), d);
      if (cmd === "始点") pts.reverse();
      shapes[i] = shape(pts, false);
    }
  }
  const ids = new Set(regions(shapes).map((f) => f.id));
  const lost = Object.keys(ops).filter(
    (k) => !k.startsWith("P") && !ids.has(k),
  );
  if (lost.length) {
    if (
      !confirm(
        "消える領域の加工設定（" + lost.join("、") + "）を解除して続けますか？",
      )
    )
      return null;
    lost.forEach((k) => delete ops[k]);
  }
  return { ...j, shapes, ops };
}
