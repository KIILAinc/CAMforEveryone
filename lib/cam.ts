import pc from "polygon-clipping";
export type Point = [number, number];
export type Poly = Point[][];
export type Shape = {
  kind: "ellipse" | "rect" | "path";
  points?: Point[];
  closed?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type Op = {
  side?: "inside" | "center" | "outside";
  type: "pocket" | "keep" | "cut" | "laser" | "trace";
  name?: string;
  tabs?: boolean;
  depth: number;
};
export type Bit = {
  kind: "flat" | "ball" | "v";
  diameter: number;
  angle: number;
  flutes: number;
  step: number;
  feed: number;
  rpm: number;
};
export const bitNames = {
  flat: "ストレート",
  ball: "ボールエンド",
  v: "Vビット",
};
export const defaultBit: Bit = {
  kind: "flat",
  diameter: 6,
  angle: 60,
  flutes: 2,
  step: 2,
  feed: 1200,
  rpm: 18000,
};
export function grooveWidth(b: Bit, d: number) {
  if (b.kind === "v")
    return Math.min(b.diameter, 2 * d * Math.tan((b.angle * Math.PI) / 360));
  if (b.kind === "ball" && d < b.diameter / 2)
    return 2 * Math.sqrt(d * (b.diameter - d));
  return b.diameter;
}
export type Job = {
  bit?: Bit;
  name: string;
  w: number;
  h: number;
  t: number;
  shapes: Shape[];
  ops: Record<string, Op>;
};
export type Face = {
  id: string;
  poly: Poly;
  center: Point;
  label: string;
  area: number;
};
export const sample: Job = {
  name: "サンプルプレート",
  w: 500,
  h: 800,
  t: 20,
  shapes: [
    { kind: "ellipse", x: 159, y: 135, w: 286, h: 380 },
    { kind: "rect", x: 58, y: 395, w: 236, h: 191 },
  ],
  ops: { A: { type: "pocket", depth: 6 } },
};
export const types = {
  pocket: "ポケット",
  cut: "切り抜き",
  keep: "切り残し",
  laser: "レーザー彫刻",
  trace: "なぞり彫り",
};
export const round = (x: number) => Math.round(x * 10) / 10;
export const shapeName = (s: Shape) =>
  s.kind === "path"
    ? "輪郭"
    : s.kind === "rect"
      ? "長方形"
      : s.w === s.h
        ? "円"
        : "楕円";
export function ring({ kind, x, y, w, h, points, closed }: Shape): Point[] {
  if (kind === "path" && points)
    return closed ? [...points, points[0]] : points;
  if (kind === "rect")
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ];
  let a = Array.from({ length: 160 }, (_, i): Point => {
    const u = (i * Math.PI) / 80;
    return [x + (w * (1 + Math.cos(u))) / 2, y + (h * (1 + Math.sin(u))) / 2];
  });
  return [...a, a[0]];
}
export function lines(shapes: Shape[]) {
  return shapes.map((s, i) => {
    const pts = ring(s),
      mid = Math.floor(pts.length / 2);
    const center =
      pts.length === 2 || s.kind !== "path"
        ? ([
            (pts[mid - 1][0] + pts[mid][0]) / 2,
            (pts[mid - 1][1] + pts[mid][1]) / 2,
          ] as Point)
        : pts[mid];
    return {
      id: "P" + (i + 1),
      label: shapeName(s),
      closed: s.kind !== "path" || !!s.closed,
      center,
      d: "M" + pts.map((p) => p.join(",")).join("L"),
    };
  });
}
export function path(poly: Poly) {
  return poly
    .map((r) => "M" + r.map((p) => p.join(",")).join("L") + "Z")
    .join("");
}
function measure(poly: Poly) {
  let area = 0,
    x = 0,
    y = 0;
  for (const r of poly)
    for (let i = 1; i < r.length; i++) {
      const [a, b] = r[i - 1],
        [c, d] = r[i],
        v = a * d - b * c;
      area += v;
      x += (a + c) * v;
      y += (b + d) * v;
    }
  return {
    area: Math.abs(area / 2),
    center: [x / (3 * area), y / (3 * area)] as Point,
  };
}
export function inside([x, y]: Point, poly: Poly) {
  let yes = false;
  for (const r of poly)
    for (let i = 1; i < r.length; i++) {
      const [a, b] = r[i - 1],
        [c, d] = r[i];
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) yes = !yes;
    }
  return yes;
}
function labelPoint(poly: Poly, c: Point): Point {
  if (inside(c, poly)) return c;
  const ys = poly
    .flat()
    .map((p) => p[1])
    .sort((a, b) => a - b);
  let best = 0,
    pt = c;
  for (let i = 1; i < ys.length; i++) {
    if (ys[i] === ys[i - 1]) continue;
    const y = (ys[i] + ys[i - 1]) / 2,
      xs: number[] = [];
    for (const ring of poly)
      for (let j = 1; j < ring.length; j++) {
        const [a, b] = ring[j - 1],
          [d, e] = ring[j];
        if (b > y !== e > y) xs.push(a + ((d - a) * (y - b)) / (e - b));
      }
    xs.sort((a, b) => a - b);
    for (let j = 1; j < xs.length; j += 2) {
      const score = (xs[j] - xs[j - 1]) * (ys[i] - ys[i - 1]);
      if (score > best) {
        best = score;
        pt = [(xs[j] + xs[j - 1]) / 2, y];
      }
    }
  }
  return pt;
}
// Partition at every crossing. Disconnected cells with the same membership get separate IDs.
export function letter(i: number): string {
  return (
    (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") +
    String.fromCharCode(65 + (i % 26))
  );
}
const memo = new WeakMap<Shape[], Face[]>();
export function regions(shapes: Shape[]): Face[] {
  const cached = memo.get(shapes);
  if (cached) return cached;
  let cells: { keys: number[]; poly: Poly; b: Shape }[] = [];
  for (const [i, s] of shapes.entries()) {
    if (s.kind === "path" && !s.closed) continue;
    const a = [ring(s)],
      next: typeof cells = [],
      overlap: Poly[] = [];
    for (const cell of cells) {
      const { keys, poly, b } = cell;
      if (
        b.x + b.w <= s.x ||
        s.x + s.w <= b.x ||
        b.y + b.h <= s.y ||
        s.y + s.h <= b.y
      ) {
        next.push(cell);
        continue;
      }
      overlap.push(poly);
      for (const p of pc.difference(poly, a)) next.push({ keys, poly: p, b });
      for (const p of pc.intersection(poly, a))
        next.push({ keys: [...keys, i], poly: p, b });
    }
    const remainder = overlap.length
      ? pc.difference(a, ...overlap)
      : s.kind === "path"
        ? pc.union(a)
        : [a];
    cells = next.concat(remainder.map((poly) => ({ keys: [i], poly, b: s })));
    if (cells.length > 250) throw Error("領域数は250以内にしてください。");
  }
  const counts = new Map<string, number>();
  const result = cells.flatMap(({ keys, poly }) => {
    const m = measure(poly);
    if (m.area < 0.001) return [];
    const k = keys.map(letter).join("+"),
      n = (counts.get(k) || 0) + 1;
    counts.set(k, n);
    return [
      {
        id: n === 1 ? k : k + "." + n,
        poly,
        area: round(m.area),
        center: labelPoint(poly, m.center),
        label: keys.length > 1 ? "重なり" : shapeName(shapes[keys[0]]),
      },
    ];
  });
  memo.set(shapes, result);
  return result;
}
export function opFor(
  type: Op["type"],
  t: number,
  depth = type === "trace" ? 1 : 6,
): Op {
  return {
    type,
    depth:
      type === "cut" || type === "keep"
        ? t
        : type === "laser"
          ? 0
          : Math.min(round(t - 0.1), Math.max(0.1, round(depth))),
  };
}
export function validate(job: Job) {
  const ok = (v: number, min: number, max: number) =>
    Number.isFinite(v) && v >= min && v <= max && round(v) === v;
  if (
    !job ||
    typeof job.name !== "string" ||
    !job.name.trim() ||
    job.name.length > 50 ||
    !ok(job.w, 10, 5000) ||
    !ok(job.h, 10, 5000) ||
    !ok(job.t, 1, 200)
  )
    throw Error(
      "材料の幅・高さは10〜5000 mm、厚さは1〜200 mmです。小数は1桁まで入力できます。",
    );
  if (job.bit) {
    const b = job.bit;
    if (
      !Object.hasOwn(bitNames, b.kind) ||
      !ok(b.diameter, 0.1, 100) ||
      !ok(b.step, 0.1, 100) ||
      !Number.isInteger(b.flutes) ||
      !ok(b.flutes, 1, 12) ||
      !ok(b.angle, 1, 179) ||
      !ok(b.rpm, 1, 100000) ||
      !ok(b.feed, 1, 100000)
    )
      throw Error("ビット情報の数値と種類を確認してください。");
  }
  if (!Array.isArray(job.shapes) || job.shapes.length > 250)
    throw Error("図形は250個まで配置できます。");
  let count = 0;
  for (const s of job.shapes) {
    if (!s || !["rect", "ellipse", "path"].includes(s.kind))
      throw Error("未対応の図形です。");
    if (s.kind === "path") {
      const pts = s.points;
      if (
        !Array.isArray(pts) ||
        typeof s.closed !== "boolean" ||
        pts.length < (s.closed ? 3 : 2) ||
        (count += pts.length) > 16000 ||
        pts.some(
          (p) =>
            !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite),
        )
      )
        throw Error(
          "座標データを確認してください。全体で16,000点まで読み込めます。",
        );
      const xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]),
        x = Math.min(...xs),
        y = Math.min(...ys);
      if (
        x < 0 ||
        y < 0 ||
        Math.max(...xs) > job.w ||
        Math.max(...ys) > job.h ||
        s.x !== x ||
        s.y !== y ||
        Math.abs(s.w - (Math.max(...xs) - x)) > 1e-6 ||
        Math.abs(s.h - (Math.max(...ys) - y)) > 1e-6 ||
        ![s.w, s.h].every(Number.isFinite)
      )
        throw Error("パスが材料の外側にあります。");
    } else if (
      !ok(s.x, 0, job.w) ||
      !ok(s.y, 0, job.h) ||
      !ok(s.w, 1, job.w) ||
      !ok(s.h, 1, job.h) ||
      round(s.x + s.w) > job.w ||
      round(s.y + s.h) > job.h
    )
      throw Error(
        "図形が材料からはみ出します。図形が収まる寸法にしてください。",
      );
  }
  if (JSON.stringify(job).length > 600000)
    throw Error("設定ファイルが大きすぎます。図形を減らしてください。");
  const faces = regions(job.shapes);
  if (!job.ops || Array.isArray(job.ops) || typeof job.ops !== "object")
    throw Error("加工設定が不正です。");
  for (const [id, o] of Object.entries(job.ops)) {
    if (
      !o ||
      (o.side !== undefined &&
        (o.type !== "trace" ||
          !["inside", "center", "outside"].includes(o.side))) ||
      (o.name !== undefined &&
        (typeof o.name !== "string" || !o.name.trim() || o.name.length > 50)) ||
      (o.tabs !== undefined &&
        (o.type !== "keep" || typeof o.tabs !== "boolean")) ||
      (o.type === "trace"
        ? !job.shapes.some((s, i) => id === "P" + (i + 1))
        : !faces.some((f) => f.id === id)) ||
      !Object.hasOwn(types, o.type) ||
      !ok(o.depth, 0, job.t) ||
      opFor(o.type, job.t, o.depth).depth !== o.depth
    )
      throw Error(
        "領域または加工深さが不正です。ポケットとなぞり彫りは板厚未満で指定してください。",
      );
  }
  return faces;
}
