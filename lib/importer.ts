import Papa from "papaparse";
import DxfParser from "dxf-parser";
import { type Point, type Shape, type Job, validate } from "./cam";
export type Curve = { points: Point[]; closed: boolean };
const close = (a: Point, b: Point) =>
  Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001;
const mm = (v: number) => Math.round(v * 10000) / 10000;
export function csv(text: string): Curve[] {
  const data = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    delimitersToGuess: [",", ";", "\t"],
    skipEmptyLines: false,
  }).data;
  while (data.length && data[0].every((a) => !a.trim())) data.shift();
  const header = (data[0] || []).map((x) =>
    x
      .toLowerCase()
      .trim()
      .replace(/[\s_\-()\[\]]/g, ""),
  );
  const col = (keys: string[]) => header.findIndex((k) => keys.includes(k));
  const x = col(["x", "xmm", "x座標", "座標x", "横"]),
    y = col(["y", "ymm", "y座標", "座標y", "縦"]);
  const id = col([
    "id",
    "pathid",
    "path",
    "group",
    "groupid",
    "line",
    "lineid",
    "strokeid",
    "contour",
    "contourid",
    "パス",
    "線番号",
  ]);
  const closed = col(["closed", "close", "isclosed", "閉じる"]);
  const named = x >= 0 && y >= 0;
  const segments = col(["x1", "startx"]) >= 0 && col(["x2", "endx"]) >= 0;
  const out = new Map<string, Curve>();
  let group = 0;
  for (const [i, row] of data.entries()) {
    if (!i && (named || segments)) continue;
    if (row.every((v) => !v.trim())) {
      group++;
      continue;
    }
    const get = (idx: number) => {
      const s = row[idx]?.trim();
      if (!s || !Number.isFinite(+s))
        throw Error(
          "CSV " +
            (i + 1) +
            " 行目の座標を確認してください。列名は x,y または path_id,x,y,closed です。",
        );
      return Number(s);
    };
    if (segments) {
      out.set("s" + i, {
        points: [
          [get(col(["x1", "startx"])), get(col(["y1", "starty"]))],
          [get(col(["x2", "endx"])), get(col(["y2", "endy"]))],
        ],
        closed: false,
      });
      continue;
    }
    const key = group + ":" + (named && id >= 0 ? row[id] : "");
    const line = out.get(key) || ({ points: [], closed: false } as Curve);
    line.points.push([get(named ? x : 0), get(named ? y : 1)]);
    if (
      named &&
      closed >= 0 &&
      /^(true|1|yes|closed|閉)$/i.test(row[closed]?.trim())
    )
      line.closed = true;
    out.set(key, line);
  }
  return segments ? join([...out.values()]) : [...out.values()];
}
// Stitch unambiguous endpoints only. Branches stay independently selectable.
function join(curves: Curve[]) {
  const open = curves.filter((c) => !c.closed && c.points.length > 1),
    done = curves.filter((c) => c.closed);
  if (open.length > 3000)
    throw Error(
      "線分が多すぎます。ポリラインに結合してから読み込んでください。",
    );
  while (open.length) {
    const { points: p } = open.pop()!;
    for (let k = 0; k < 2; k++) {
      while (!close(p[0], p.at(-1)!)) {
        const end = p.at(-1)!,
          matches = open.filter(
            (c) => close(c.points[0], end) || close(c.points.at(-1)!, end),
          );
        if (matches.length !== 1) break;
        const next = matches[0];
        open.splice(open.indexOf(next), 1);
        if (!close(next.points[0], end)) next.points.reverse();
        p.push(...next.points.slice(1));
      }
      p.reverse();
    }
    done.push({ points: p, closed: close(p[0], p.at(-1)!) });
  }
  return done;
}
const tau = Math.PI * 2;
type Vertex = { x: number; y: number; bulge?: number };
function arc(
  x: number,
  y: number,
  rx: number,
  ry: number,
  a: number,
  sweep: number,
  r = 0,
): Point[] {
  const n = Math.max(4, Math.ceil((160 * Math.abs(sweep)) / tau));
  if (!Number.isFinite(n) || n > 1000) throw Error("円弧の角度が不正です。");
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = a + (sweep * i) / n,
      X = rx * Math.cos(u),
      Y = ry * Math.sin(u);
    return [
      x + X * Math.cos(r) - Y * Math.sin(r),
      y + X * Math.sin(r) + Y * Math.cos(r),
    ];
  });
}
function poly(v: Vertex[], closed: boolean) {
  const p: Point[] = [];
  v.forEach(({ x, y, bulge: b }, i) => {
    if (!b || (!closed && i === v.length - 1)) {
      p.push([x, y]);
      return;
    }
    const q = v[(i + 1) % v.length],
      dx = q.x - x,
      dy = q.y - y,
      k = (1 - b * b) / (4 * b),
      cx = x + dx / 2 - dy * k,
      cy = y + dy / 2 + dx * k;
    const rad = Math.hypot(x - cx, y - cy);
    p.push(
      ...arc(
        cx,
        cy,
        rad,
        rad,
        Math.atan2(y - cy, x - cx),
        4 * Math.atan(b),
      ).slice(0, -1),
    );
  });
  return p;
}
function spline(ctrl: Vertex[], knots: number[], degree: number) {
  if (
    !ctrl ||
    !knots ||
    degree < 1 ||
    degree > 10 ||
    knots.length !== ctrl.length + degree + 1
  )
    throw Error("このスプラインはポリラインに変換してください。");
  const p: Point[] = [];
  for (let i = degree; i < ctrl.length; i++) {
    if (knots[i] === knots[i + 1]) continue;
    for (let k = 0; k <= 18; k++) {
      const t = knots[i] + ((knots[i + 1] - knots[i]) * k) / 18;
      const d: Point[] = ctrl.slice(i - degree, i + 1).map((q) => [q.x, q.y]);
      for (let r = 1; r <= degree; r++)
        for (let j = degree; j >= r; j--) {
          const l = i - degree + j,
            a = (t - knots[l]) / (knots[l + degree + 1 - r] - knots[l]);
          d[j] = [
            d[j - 1][0] * (1 - a) + d[j][0] * a,
            d[j - 1][1] * (1 - a) + d[j][1] * a,
          ];
        }
      p.push(d[degree]);
    }
  }
  return p;
}
export function dxf(text: string, warnings: string[] = []) {
  const doc = new DxfParser().parseSync(text);
  if (!doc) throw Error("DXFを解析できません。");
  const units = Number(doc.header?.$INSUNITS || 0),
    k = (
      { 0: 1, 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100 } as Record<
        number,
        number
      >
    )[units];
  if (!k) throw Error("DXFの単位をmmに変換してください。");
  if (!units) warnings.push("単位指定なしのため mm として読み込みました。");
  const skipped = new Set<string>(),
    curves: Curve[] = [];
  for (const e of doc.entities as any[]) {
    let p: Point[] = [],
      closed = false;
    if (["LINE", "LWPOLYLINE", "POLYLINE"].includes(e.type)) {
      closed = !!e.shape;
      p = poly(e.vertices, closed);
    } else if (["ARC", "CIRCLE", "ELLIPSE"].includes(e.type)) {
      let a = e.startAngle || 0,
        b = e.endAngle ?? tau;
      if (b <= a) b += tau;
      closed = e.type === "CIRCLE" || Math.abs(b - a - tau) < 1e-5;
      const axis = e.majorAxisEndPoint,
        rx = axis ? Math.hypot(axis.x, axis.y) : e.radius;
      p = arc(
        e.center.x,
        e.center.y,
        rx,
        rx * (e.axisRatio || 1),
        a,
        closed ? tau : b - a,
        axis ? Math.atan2(axis.y, axis.x) : 0,
      );
    } else if (e.type === "SPLINE" && !e.rational) {
      p = spline(e.controlPoints, e.knotValues, e.degreeOfSplineCurve);
      closed = !!e.closed;
    } else {
      skipped.add(e.type);
      continue;
    }
    curves.push({ points: p.map(([x, y]) => [x * k, -y * k]), closed });
  }
  if (skipped.size) warnings.push("対象外の要素 " + [...skipped].join(", "));
  return join(curves);
}
export function drawing(curves: Curve[], name: string, old: Job): Job {
  const clean = curves
    .map((c) => {
      const pts = c.points.filter((p, i, a) => !i || !close(p, a[i - 1]));
      let closed = c.closed;
      if (pts.length > 2 && close(pts[0], pts.at(-1)!)) {
        closed = true;
        pts.pop();
      }
      return { closed, pts };
    })
    .filter((c) => c.pts.length >= (c.closed ? 3 : 2));
  if (!clean.length)
    throw Error(
      "ベクターパスが見つかりません。文字はアウトラインに、画像はベクターに変換してください。",
    );
  const all = clean.flatMap((c) => c.pts);
  if (all.length > 16000 || clean.length > 250)
    throw Error("一度に読み込めるのは250パス・合計16,000点までです。");
  const xs = all.map((p) => p[0]),
    ys = all.map((p) => p[1]),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys);
  const w = mm(Math.max(...xs) - x0),
    h = mm(Math.max(...ys) - y0);
  if (w > old.w || h > old.h)
    throw Error(
      "図面は " +
        w +
        " × " +
        h +
        " mm です。下部の材料寸法を広げてから読み込んでください。",
    );
  const shapes: Shape[] = clean.map(({ closed, pts }) => {
    const points: Point[] = pts.map(([x, y]) => [
      mm(x - x0 + (old.w - w) / 2),
      mm(y - y0 + (old.h - h) / 2),
    ]);
    const xx = points.map((p) => p[0]),
      yy = points.map((p) => p[1]),
      x = Math.min(...xx),
      y = Math.min(...yy);
    return {
      kind: "path",
      points,
      closed,
      x,
      y,
      w: mm(Math.max(...xx) - x),
      h: mm(Math.max(...yy) - y),
    };
  });
  const job = { ...old, name: name.slice(0, 50), shapes, ops: {} };
  validate(job);
  return job;
}
export async function readFile(file: File, current: Job) {
  if (file.size > 25000000)
    throw Error("25 MB以内のファイルを選んでください。");
  const ext = file.name.split(".").pop()?.toLowerCase(),
    warnings: string[] = [];
  if (ext === "json") {
    const job = JSON.parse(await file.text()) as Job;
    validate(job);
    return { job, warnings };
  }
  let curves: Curve[];
  if (ext === "csv") curves = csv(await file.text());
  else if (ext === "dxf") curves = dxf(await file.text(), warnings);
  else if (ext === "ai")
    curves = await (
      await import("./illustrator")
    ).illustrator(new Uint8Array(await file.arrayBuffer()), warnings);
  else throw Error("DXF・AI・CSV・JSONに対応しています。");
  return { job: drawing(curves, file.name, current), warnings };
}
