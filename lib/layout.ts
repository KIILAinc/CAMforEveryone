import {
  ring,
  inside,
  round,
  defaultBit,
  regions,
  type Job,
  type Shape,
  type Point,
} from "./cam";
export function bounds(points: Point[]) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export function parts(j: Job) {
  const ss = j.shapes,
    groups = ss.map((_, i) => i);
  function join(i: number, k: number) {
    const a = groups[i],
      b = groups[k];
    groups.forEach((v, n) => {
      if (v === b) groups[n] = a;
    });
  }
  const rings = ss.map(ring);
  ss.forEach((s, i) =>
    ss.forEach((q, k) => {
      if (
        i === k ||
        (s.kind === "path" && !s.closed) ||
        q.x < s.x ||
        q.y < s.y ||
        q.x + q.w > s.x + s.w ||
        q.y + q.h > s.y + s.h
      )
        return;
      if (rings[k].every((p) => inside(p, [rings[i]]))) join(i, k);
    }),
  );
  for (const id of Object.keys(j.ops)) {
    if (!id.includes("+")) continue;
    const ids = id
      .split(".")[0]
      .split("+")
      .map(
        (l) => [...l].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1,
      );
    ids.forEach((i) => join(ids[0], i));
  }
  return [...new Set(groups)].map((g) => {
    const ids = groups.flatMap((v, i) => (v === g ? [i] : []));
    return { ids, ...bounds(ids.flatMap((i) => rings[i])) };
  });
}
export type Part = ReturnType<typeof parts>[number];
export function transform(j: Job, p: Part, dx = 0, dy = 0, k = 1, degrees = 0) {
  const a = (degrees * Math.PI) / 180,
    c = Math.cos(a) * k,
    s = Math.sin(a) * k,
    cx = p.x + p.w / 2,
    cy = p.y + p.h / 2;
  const fix = (v: number) => Math.round(v * 1e8) / 1e8;
  return {
    ...j,
    shapes: j.shapes.map((q, i): Shape => {
      if (!p.ids.includes(i)) return q;
      if (!degrees && k === 1 && q.kind !== "path")
        return { ...q, x: round(q.x + dx), y: round(q.y + dy) };
      const closed = q.kind !== "path" || !!q.closed;
      const pts = ring(q);
      if (closed) pts.pop();
      const points = pts.map(([x, y]): Point => [
        fix(cx + dx + (x - cx) * c - (y - cy) * s),
        fix(cy + dy + (x - cx) * s + (y - cy) * c),
      ]);
      return { kind: "path", closed, points, ...bounds(points) };
    }),
  };
}
export function arrange(j: Job) {
  const gap = 2 * (j.bit || defaultBit).diameter;
  const list = parts(j);
  if (!list.length) throw Error("図形を作成または読み込んでください。");
  for (const order of [list, [...list].sort((a, b) => b.h - a.h)]) {
    let next = j;
    const placed: Part[] = [];
    for (const p of order) {
      let found = false;
      for (const y of [0, ...placed.map((q) => q.y + q.h + gap)].sort(
        (a, b) => a - b,
      )) {
        if (y + p.h > j.h + 1e-7) break;
        let x = 0;
        for (const q of placed) {
          if (
            q.y + q.h + gap <= y + 1e-7 ||
            y + p.h + gap <= q.y + 1e-7 ||
            x + p.w + gap <= q.x + 1e-7
          )
            continue;
          x = Math.max(x, q.x + q.w + gap);
        }
        if (x + p.w > j.w + 1e-7) continue;
        next = transform(next, p, x - p.x, y - p.y);
        placed.push({ ...p, x, y });
        placed.sort((a, b) => a.x - b.x);
        found = true;
        break;
      }
      if (!found) break;
    }
    if (placed.length === list.length) return next;
  }
  throw Error(
    "間隔 " +
      gap +
      " mm で配置できません。材料寸法または部材の向きを変更してください。",
  );
}
export function partsBox(j: Job, p: Part) {
  return bounds(p.ids.flatMap((i) => ring(j.shapes[i])));
}
